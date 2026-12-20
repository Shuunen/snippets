import { randomInt } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { isIPv4 } from 'node:net'
import type { NetworkInterfaceInfo } from 'node:os'
import { performance } from 'node:perf_hooks'
import { sleep } from 'shuutils'

// The logic of dns-bench.cli.ts : the servers, the raw UDP queries and the benchmark of one server, without any output.

export const config = {
  /** a server that never answered is abandoned after this number of failed queries in a row */
  maxConsecutiveFailures: 3,
  /** pause between two queries to the same server, to stay under the rate limits */
  pauseMs: 200,
  /** how many times each domain is resolved by each server */
  testsPerDomain: 3,
  /** a query without answer after this duration is a failure */
  timeoutMs: 2000,
}

/** name of the DNS configured on this machine */
export const localDnsName = 'Local DNS'

// ["CleanBrowsing"]="185.228.168.168" # no free tier
// ["DNS0.eu"]="193.110.81.0" # closed
export const defaultServers: Record<string, string> = {
  AdGuard: '94.140.14.14',
  Cloudflare: '1.1.1.1',
  Comodo: '8.26.56.26',
  ControlD: '76.76.2.0',
  'DNS.SB': '185.222.222.222',
  DNS4EU: '86.54.11.100',
  FDN: '80.67.169.12',
  Google: '8.8.8.8',
  Level3: '4.2.2.2',
  NextDNS: '45.90.28.96',
  OpenDNS: '208.67.222.222',
  Quad9: '9.9.9.9',
}

/** popular websites */
export const defaultDomains = ['google.com', 'facebook.com', 'amazon.com', 'youtube.com', 'wikipedia.org', 'reddit.com', 'netflix.com', 'github.com', '1337x.to', 'c411.org', 'yggreborn.org']

const dnsPort = 53
const pairSize = 2
const byteRange = 256
const idRange = 65_536
/** the response code is the low 4 bits of the 4th byte */
const rcodeRange = 16
const rcodeOffset = 3
const answerCountOffset = 6
const headerLength = 12

export type Server = { ip: string; name: string }

/** what a DNS server answered to one query */
export type QueryResult = {
  /** why the query succeeded or failed */
  detail: string
  /** time to get the answer in milliseconds */
  ms: number
  ok: boolean
}

export type ServerResult = Server & {
  /** median time of the first query of each domain in milliseconds, the caches of the server are probably cold, undefined if every query failed */
  coldMs?: number
  failures: number
  /** median time of the successful queries in milliseconds, one slow query does not skew it, undefined if every query failed */
  medianMs?: number
  successes: number
}

/** asks one DNS server to resolve one domain */
export type QueryFunction = (ip: string, domain: string) => Promise<QueryResult>

/** a query that just ended, for the debug output */
export type QueryInfo = { domain: string; index: number; result: QueryResult; server: Server; total: number }

export type BenchOptions = {
  maxConsecutiveFailures: number
  onQuery?: (info: QueryInfo) => void
  pauseMs: number
  query: QueryFunction
  testsPerDomain: number
}

export type Settings = { debug: boolean; domains: string[]; testsPerDomain: number }

/**
 * Say what has to be tested
 * @param options - the options of the command line
 * @param options.debug - true to show every query
 * @param options.fast - true to test every server once with google.com only
 * @returns the settings
 */
export function parseArguments(options: { debug?: boolean; fast?: boolean }): Settings {
  const fast = options.fast === true
  return {
    debug: options.debug === true,
    domains: fast ? ['google.com'] : defaultDomains,
    testsPerDomain: fast ? 1 : config.testsPerDomain,
  }
}

/**
 * Give the first IPv4 address, IPv6 servers are not tested yet
 * @param servers - the DNS servers configured on this machine
 * @returns the address or undefined
 */
export function pickLocalDns(servers: readonly string[]) {
  return servers.find(server => isIPv4(server))
}

/**
 * Give the address of this machine on the first active IPv4 network
 * @param interfaces - the network interfaces
 * @returns the address or undefined
 */
export function pickPrivateIp(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>) {
  for (const infos of Object.values(interfaces)) {
    const found = (infos ?? []).find(info => info.family === 'IPv4' && !info.internal)
    if (found) return found.address
  }
  return undefined
}

/**
 * List the servers to test : the local DNS first, then the others alphabetically
 * @param servers - the servers by name
 * @param localIp - the DNS configured on this machine, ignored when it is already in the list
 * @returns the servers in the order of the test
 */
export function buildServers(servers: Readonly<Record<string, string>>, localIp?: string): Server[] {
  const list = Object.entries(servers)
    .map(([name, ip]) => ({ ip, name }))
    .toSorted((first, second) => first.name.localeCompare(second.name, 'en'))
  if (localIp === undefined || list.some(server => server.ip === localIp)) return list
  return [{ ip: localIp, name: localDnsName }, ...list]
}

/**
 * Build a DNS query asking the A records of a domain
 * @param domain - the domain like google.com
 * @param id - the id of the query, between 0 and 65535
 * @returns the bytes to send
 */
export function buildQuery(domain: string, id: number) {
  const header = [Math.floor(id / byteRange), id % byteRange, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]
  const labels = domain.split('.').flatMap(label => [label.length, ...Buffer.from(label, 'ascii')])
  return Uint8Array.from([...header, ...labels, 0, 0, 1, 0, 1])
}

/**
 * Tell if a DNS response is a valid answer to our query
 * @param response - the bytes received
 * @param id - the id of the query
 * @returns ok when there is at least one answer, with the reason
 */
export function parseResponse(response: Uint8Array, id: number) {
  if (response.length < headerLength) return { detail: `response too short (${response.length} bytes)`, ok: false }
  const view = new DataView(response.buffer, response.byteOffset, response.byteLength)
  const responseId = view.getUint16(0)
  if (responseId !== id) return { detail: `unexpected response id ${responseId}, expected ${id}`, ok: false }
  const rcode = view.getUint8(rcodeOffset) % rcodeRange
  const answers = view.getUint16(answerCountOffset)
  const ok = rcode === 0 && answers > 0
  return { detail: `rcode=${rcode} answers=${answers}`, ok }
}

/**
 * Resolve a domain with one DNS server, using a raw UDP query so it works without dig
 * @param ip - the DNS server
 * @param domain - the domain to resolve
 * @param options - the port and the timeout, to test against a local server
 * @param options.port - the port of the DNS server
 * @param options.timeoutMs - the duration after which the query is a failure
 * @returns the result, never throws
 */
export async function queryDns(ip: string, domain: string, options: { port?: number; timeoutMs?: number } = {}): Promise<QueryResult> {
  const { port = dnsPort, timeoutMs = config.timeoutMs } = options
  const id = randomInt(idRange)
  const socket = createSocket('udp4')
  const start = performance.now()
  const elapsed = () => Math.round(performance.now() - start)
  try {
    // the answer cannot arrive before the listener is added, the events are emitted on a later tick
    socket.send(buildQuery(domain, id), port, ip)
    const [message] = (await once(socket, 'message', { signal: AbortSignal.timeout(timeoutMs) })) as [Uint8Array]
    return { ...parseResponse(message, id), ms: elapsed() }
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'AbortError'
    return { detail: isTimeout ? `timeout after ${timeoutMs}ms` : String(error), ms: elapsed(), ok: false }
  } finally {
    socket.close()
  }
}

/**
 * Give the middle value of some times, one slow query does not skew it like it does with an average
 * @param values - the times in milliseconds
 * @returns the median, undefined when there is no value
 */
export function median(values: readonly number[]) {
  if (values.length === 0) return undefined
  const sorted = values.toSorted((first, second) => first - second)
  // one value when there is an odd number of values, the two in the middle otherwise
  const middle = sorted.slice(Math.floor((sorted.length - 1) / pairSize), Math.floor(sorted.length / pairSize) + 1)
  return middle.reduce((total, value) => total + value, 0) / middle.length
}

/** failures on at least this number of distinct domains are needed to abandon a server, a burst of drops on the very first domain does not prove it is dead */
const minFailedDomains = 2

type Progress = { consecutiveFailures: number; failedDomains: string[]; failures: number; firstTimes: number[]; times: number[] }

type Task = { domain: string; index: number }

type Context = { options: BenchOptions; server: Server }

/**
 * Run the remaining queries of a server one after the other
 * @param context - the server to test, how to query, how long to wait, who to tell
 * @param tasks - the queries left to do
 * @param progress - what happened so far
 * @returns what happened, the queries skipped when giving up are failures
 */
async function runTasks(context: Context, tasks: readonly Task[], progress: Progress): Promise<Progress> {
  const [task, ...rest] = tasks
  if (task === undefined) return progress
  const { options, server } = context
  const { domain, index } = task
  const result = await options.query(server.ip, domain)
  options.onQuery?.({ domain, index, result, server, total: options.testsPerDomain })
  const next: Progress = result.ok
    ? { consecutiveFailures: 0, failedDomains: progress.failedDomains, failures: progress.failures, firstTimes: index === 1 ? [...progress.firstTimes, result.ms] : progress.firstTimes, times: [...progress.times, result.ms] }
    : { ...progress, consecutiveFailures: progress.consecutiveFailures + 1, failedDomains: progress.failedDomains.includes(domain) ? progress.failedDomains : [...progress.failedDomains, domain], failures: progress.failures + 1 }
  const isDead = next.times.length === 0 && next.consecutiveFailures >= options.maxConsecutiveFailures && next.failedDomains.length >= minFailedDomains
  if (isDead) return { ...next, failures: next.failures + rest.length }
  await sleep(options.pauseMs)
  return runTasks(context, rest, next)
}

/**
 * Test one server with every domain, a server answering nothing is abandoned after a few failures instead of waiting for every timeout
 * @param server - the server to test
 * @param domains - the domains to resolve
 * @param options - how to query, how long to wait, who to tell
 * @returns the median times and the failures
 */
export async function benchServer(server: Server, domains: readonly string[], options: BenchOptions): Promise<ServerResult> {
  const tasks = domains.flatMap(domain => Array.from({ length: options.testsPerDomain }, (_value, index) => ({ domain, index: index + 1 })))
  const { failures, firstTimes, times } = await runTasks({ options, server }, tasks, { consecutiveFailures: 0, failedDomains: [], failures: 0, firstTimes: [], times: [] })
  return { ...server, coldMs: median(firstTimes), failures, medianMs: median(times), successes: times.length }
}
