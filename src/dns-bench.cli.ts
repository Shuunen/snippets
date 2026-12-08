#!/usr/bin/env bun
import { getServers } from 'node:dns'
import { networkInterfaces } from 'node:os'
import { performance } from 'node:perf_hooks'
import { cac } from 'cac'
import { blue, bold, green, Logger, red, yellow } from 'shuutils'
import { type BenchOptions, benchServer, buildServers, config, defaultServers, parseArguments, pickLocalDns, pickPrivateIp, type QueryInfo, queryDns, type ServerResult, type Settings } from './dns-bench.node.ts'

// Test and rank DNS servers by speed, the portable version of dns-bench.sh : same idea, same servers, works on Windows and Linux without dig.
// Adapted from https://github.com/tushgaurav/dns-bench
// The DNS configured on this machine is tested first, every server is tested at the same time.
// use me like :
//  bun ~/Projects/github/snippets/src/dns-bench.cli.ts          # test every server with every domain, 3 times each
//  bun ~/Projects/github/snippets/src/dns-bench.cli.ts --fast   # test every server once with google.com
//  bun ~/Projects/github/snippets/src/dns-bench.cli.ts --debug  # show every query, its duration and why it failed
//  bun ~/Projects/github/snippets/src/dns-bench.cli.ts --help   # show the options

const columns = { avg: 12, failures: 8, ip: 18, name: 22, rank: 6 }
const columnGap = 2
const topRanks = 3
const msInSecond = 1000
const decimals = 2
const bannerWidth = 59
const halfDivisor = 2

/**
 * Put a text in the middle of a column
 * @param text the text
 * @param width the width of the column
 * @returns the padded text
 */
export function center(text: string, width: number) {
  const pad = Math.max(0, Math.floor((width - text.length) / halfDivisor))
  return `${' '.repeat(pad)}${text}`.padEnd(width)
}

/**
 * Sort the servers from the fastest to the slowest, the servers that never answered are last
 * @param results the results of every server
 * @returns the sorted results
 */
export function rankResults(results: readonly ServerResult[]) {
  const answered = results.filter((result): result is ServerResult & { averageMs: number } => result.averageMs !== undefined).toSorted((first, second) => first.averageMs - second.averageMs)
  return [...answered, ...results.filter(result => result.averageMs === undefined)]
}

/**
 * Describe the result of a server, shown as soon as the server is done
 * @param result the result
 * @returns the line
 */
export function formatServerLine(result: ServerResult) {
  const label = `${bold(result.name)} (${result.ip})`
  if (result.averageMs === undefined) return `${label} ${red(`failed, no answer (${result.failures} failures)`)}`
  return `${label} ${green(`${result.averageMs.toFixed(decimals)}ms`)} on average (${result.successes} successful queries, ${result.failures} failures)`
}

const noColor = (text: string) => text

/**
 * Pick the color of a row : green for the fastest server, yellow for the podium, red for a server that never answered
 * @param index the rank of the row, from 0
 * @param answered true if the server answered at least once
 * @returns the function painting the text
 */
function colorOf(index: number, answered: boolean) {
  if (!answered) return red
  if (index === 0) return green
  if (index < topRanks) return yellow
  return noColor
}

/**
 * Build the ranking table
 * @param results the results of every server
 * @returns the lines to print, only the row cells are painted so the columns stay aligned
 */
export function formatTable(results: readonly ServerResult[]) {
  const { avg, failures, ip, name, rank } = columns
  const header = `${center('Rank', rank)}${'DNS Provider'.padEnd(name)}${'IP Address'.padEnd(ip)}${center('Avg Response', avg)}  ${center('Failures', failures)}`
  const separator = `${center('----', rank)}${'-'.repeat(name - columnGap)}  ${'-'.repeat(ip - columnGap)}  ${'-'.repeat(avg)}  ${'-'.repeat(failures)}`
  const rows = rankResults(results).map((result, index) => {
    const position = result.averageMs === undefined ? '-' : String(index + 1)
    const time = result.averageMs === undefined ? 'failed' : `${Math.round(result.averageMs)} ms`
    const paint = colorOf(index, result.averageMs !== undefined)
    const cells = `${center(position, rank)}${result.name.padEnd(name)}${result.ip.padEnd(ip)}${center(time, avg)}`
    const failureCell = center(String(result.failures), failures)
    return `${paint(cells)}  ${result.failures > 0 ? red(failureCell) : failureCell}`
  })
  return [bold(header), bold(separator), ...rows]
}

/**
 * Build the banner printed at start
 * @param version the version of the script
 * @returns the lines
 */
export function formatBanner(version: string) {
  const title = center(`Starting dnsBench v${version}`, bannerWidth)
  return [
    '',
    '      ▌    ▄       ▌',
    '     ▛▌▛▌▛▘▙▘█▌▛▌▛▘▛▌ inspired by github.com/tushgaurav/dns-bench',
    '     ▙▌▌▌▄▌▙▘▙▖▌▌▙▖▌▌ Test and rank DNS servers by speed.',
    '',
    `╔${'═'.repeat(bannerWidth)}╗`,
    `║${title}║`,
    `╚${'═'.repeat(bannerWidth)}╝`,
    '',
  ]
}

/**
 * Describe what is going to be tested
 * @param serversCount the number of servers
 * @param settings the options
 * @returns the line
 */
export function describePlan(serversCount: number, settings: Pick<Settings, 'domains' | 'testsPerDomain'>) {
  const domains = settings.domains.length === 1 ? '1 domain' : `${settings.domains.length} domains`
  return `Testing ${serversCount} DNS servers with ${domains}, ${settings.testsPerDomain} time(s) each...`
}

/* v8 ignore start */

const logger = new Logger()

const version = '0.2'

/**
 * Log every query that ended, the logger shows it only in debug mode
 * @param info the query
 */
function logQuery(info: QueryInfo) {
  const { domain, index, result, server, total } = info
  logger.debug(`${server.name} ${domain} (${index}/${total}): ${result.ok ? 'ok' : 'FAILED'} after ${result.ms}ms - ${result.detail}`)
}

/**
 * Start the cli
 */
async function main() {
  const cli = cac('dns-bench')
  cli.option('--fast', 'test every server once with google.com')
  cli.option('--debug', 'show every query, its duration and why it failed')
  cli.help()
  const { options: flags } = cli.parse()
  if (flags.help === true) return
  const settings = parseArguments({ debug: flags.debug === true, fast: flags.fast === true })
  if (settings.debug) logger.options.minimumLevel = '1-debug'
  const localIp = pickLocalDns(getServers())
  const servers = buildServers(defaultServers, localIp)
  const banner = formatBanner(version).map(line => blue(bold(line)))
  const privateIp = pickPrivateIp(networkInterfaces()) ?? 'unknown'
  process.stdout.write(`${banner.join('\n')}\n${yellow(`Your Private IP: ${bold(privateIp)}`)}\n`)
  if (localIp === undefined) logger.warn('Local DNS not detected, only the public servers are tested')
  logger.info(describePlan(servers.length, settings))
  const start = performance.now()
  const options: BenchOptions = { maxConsecutiveFailures: config.maxConsecutiveFailures, onQuery: logQuery, pauseMs: config.pauseMs, query: queryDns, testsPerDomain: settings.testsPerDomain }
  const results = await Promise.all(
    servers.map(async server => {
      const result = await benchServer(server, settings.domains, options)
      logger.info(formatServerLine(result))
      return result
    }),
  )
  logger.info(`Done in ${((performance.now() - start) / msInSecond).toFixed(1)}s`)
  process.stdout.write(`\n${formatTable(results).join('\n')}\n`)
}

/* v8 ignore stop */

// avoid running this script if it's imported for testing
/* v8 ignore if */
if (process.argv[1]?.includes('dns-bench.cli.ts'))
  try {
    await main()
  } catch (error) {
    logger.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
