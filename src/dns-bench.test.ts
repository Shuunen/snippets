import { createSocket, type Socket } from 'node:dgram'
import { once } from 'node:events'
import type { NetworkInterfaceInfo } from 'node:os'
import { performance } from 'node:perf_hooks'
import { stripVTControlCharacters } from 'node:util'
import { invariant } from 'es-toolkit'
import { center, describePlan, diagnose, formatBanner, formatMs, formatServerLine, formatTable, rankResults } from './dns-bench.cli.ts'
import {
  benchServer,
  buildQuery,
  buildServers,
  config,
  defaultDomains,
  defaultServers,
  localDnsName,
  median,
  parseArguments,
  parseResponse,
  pickLocalDns,
  pickPrivateIp,
  type QueryFunction,
  type QueryInfo,
  queryDns,
  type ServerResult,
} from './dns-bench.node.ts'

const server = { ip: '1.1.1.1', name: 'Cloudflare' }

// a response to a query : same id, the response flag, the rcode and the number of answers
function buildResponse(id: number, rcode: number, answers: number) {
  const response = new Uint8Array(12)
  const view = new DataView(response.buffer)
  view.setUint16(0, id)
  view.setUint8(2, 0x81)
  view.setUint8(3, 0x80 + rcode)
  view.setUint16(6, answers)
  return response
}

// the pause of the tests is removed to keep them fast
const fastOptions = { maxConsecutiveFailures: config.maxConsecutiveFailures, pauseMs: 0, testsPerDomain: 2 }

function networkInfo(address: string, extra: Partial<NetworkInterfaceInfo> = {}) {
  return { address, cidr: `${address}/24`, family: 'IPv4', internal: false, mac: '00:00:00:00:00:00', netmask: '255.255.255.0', ...extra } as NetworkInterfaceInfo
}

function answer(ms: number): QueryFunction {
  return () => Promise.resolve({ detail: 'ok', ms, ok: true })
}

const fail: QueryFunction = () => Promise.resolve({ detail: 'timeout', ms: 2000, ok: false })

function serverResult(name: string, medianMs: number | undefined, failures = 0, coldMs = medianMs): ServerResult {
  return { coldMs, failures, ip: '1.2.3.4', medianMs, name, successes: medianMs === undefined ? 0 : 3 }
}

function plain(lines: string[]) {
  return lines.map(line => stripVTControlCharacters(line))
}

describe('parseArguments', () => {
  it('parseArguments A defaults', () => {
    expect(parseArguments({})).toStrictEqual({ debug: false, domains: defaultDomains, testsPerDomain: config.testsPerDomain })
  })

  it('parseArguments B fast', () => {
    expect(parseArguments({ fast: true })).toStrictEqual({ debug: false, domains: ['google.com'], testsPerDomain: 1 })
  })

  it('parseArguments C debug', () => {
    expect(parseArguments({ debug: true }).debug).toBe(true)
  })
})

describe('pickLocalDns', () => {
  it('pickLocalDns A first IPv4, IPv6 ignored', () => {
    expect(pickLocalDns(['fe80::1', '10.1.0.2', '8.8.8.8'])).toBe('10.1.0.2')
  })

  it('pickLocalDns B nothing found', () => {
    expect(pickLocalDns([])).toBeUndefined()
    expect(pickLocalDns(['fe80::1'])).toBeUndefined()
  })
})

describe('pickPrivateIp', () => {
  it('pickPrivateIp A first external IPv4', () => {
    const interfaces = {
      empty: undefined,
      lo: [networkInfo('127.0.0.1', { internal: true })],
      v6: [networkInfo('fe80::1', { family: 'IPv6' })],
      wifi: [networkInfo('10.1.6.134')],
    }
    expect(pickPrivateIp(interfaces)).toBe('10.1.6.134')
  })

  it('pickPrivateIp B no network', () => {
    expect(pickPrivateIp({})).toBeUndefined()
  })
})

describe('buildServers', () => {
  it('buildServers A alphabetical, local DNS first', () => {
    const servers = buildServers({ Beta: '1.1.1.1', Zeta: '9.9.9.9', alpha: '8.8.8.8' }, '10.1.0.2')
    const names = servers.map(item => item.name)
    expect(names).toStrictEqual([localDnsName, 'alpha', 'Beta', 'Zeta'])
    expect(servers[0]).toStrictEqual({ ip: '10.1.0.2', name: localDnsName })
  })

  it('buildServers B local DNS already in the list', () => {
    const servers = buildServers(defaultServers, '8.8.8.8')
    expect(servers).toHaveLength(Object.keys(defaultServers).length)
    expect(servers.some(item => item.name === localDnsName)).toBe(false)
  })

  it('buildServers C local DNS not detected', () => {
    expect(buildServers(defaultServers)).toHaveLength(Object.keys(defaultServers).length)
  })
})

describe('median', () => {
  it('median A odd count, the middle value', () => {
    expect(median([30, 10, 20])).toBe(20)
  })

  it('median B even count, the mean of the two middle values', () => {
    expect(median([40, 10, 30, 20])).toBe(25)
  })

  it('median C one value and no value', () => {
    expect(median([7])).toBe(7)
    expect(median([])).toBeUndefined()
  })

  it('median D one slow query does not skew it', () => {
    expect(median([2, 3, 3, 2500, 3])).toBe(3)
  })
})

describe('buildQuery', () => {
  it('buildQuery A header, labels and A record question', () => {
    const query = buildQuery('a.bc', 258)
    expect([...query]).toStrictEqual([1, 2, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 97, 2, 98, 99, 0, 0, 1, 0, 1])
  })
})

describe('parseResponse', () => {
  it('parseResponse A answer found', () => {
    expect(parseResponse(buildResponse(1234, 0, 2), 1234)).toStrictEqual({ detail: 'rcode=0 answers=2', ok: true })
  })

  it('parseResponse B too short', () => {
    expect(parseResponse(new Uint8Array(5), 1)).toStrictEqual({ detail: 'response too short (5 bytes)', ok: false })
  })

  it('parseResponse C wrong id', () => {
    expect(parseResponse(buildResponse(1, 0, 1), 2)).toStrictEqual({ detail: 'unexpected response id 1, expected 2', ok: false })
  })

  it('parseResponse D domain not found', () => {
    expect(parseResponse(buildResponse(7, 3, 0), 7)).toStrictEqual({ detail: 'rcode=3 answers=0', ok: false })
  })

  it('parseResponse E no answer', () => {
    expect(parseResponse(buildResponse(7, 0, 0), 7).ok).toBe(false)
  })

  it('parseResponse F works on a view of a bigger buffer', () => {
    const big = new Uint8Array(40)
    big.set(buildResponse(9, 0, 1), 20)
    expect(parseResponse(big.subarray(20), 9).ok).toBe(true)
  })
})

describe('queryDns', () => {
  const sockets: Socket[] = []

  // a fake DNS server on a free local port, answering with the given function
  async function startServer(respond: (query: Buffer) => Uint8Array | undefined) {
    const socket = createSocket('udp4')
    sockets.push(socket)
    socket.on('message', (query, remote) => {
      const response = respond(query)
      if (response) socket.send(response, remote.port, remote.address)
    })
    socket.bind(0, '127.0.0.1')
    await once(socket, 'listening')
    return socket.address().port
  }

  afterEach(() => {
    for (const socket of sockets.splice(0)) socket.close()
  })

  it('queryDns A answer received', async () => {
    const port = await startServer(query => buildResponse(query.readUInt16BE(0), 0, 1))
    const result = await queryDns('127.0.0.1', 'google.com', { port, timeoutMs: 1000 })
    expect(result.ok).toBe(true)
    expect(result.detail).toBe('rcode=0 answers=1')
    expect(result.ms).toBeGreaterThanOrEqual(0)
  })

  it('queryDns B the server answers an error', async () => {
    const port = await startServer(query => buildResponse(query.readUInt16BE(0), 2, 0))
    const result = await queryDns('127.0.0.1', 'google.com', { port, timeoutMs: 1000 })
    expect(result.ok).toBe(false)
    expect(result.detail).toBe('rcode=2 answers=0')
  })

  it('queryDns C the server never answers', async () => {
    const port = await startServer(() => undefined)
    const result = await queryDns('127.0.0.1', 'google.com', { port, timeoutMs: 100 })
    expect(result.ok).toBe(false)
    expect(result.detail).toBe('timeout after 100ms')
    expect(result.ms).toBeGreaterThanOrEqual(90)
  })

  it('queryDns D the query cannot be sent', async () => {
    const result = await queryDns('127.0.0.1', 'google.com', { port: 0, timeoutMs: 100 })
    expect(result.ok).toBe(false)
    expect(result.detail).not.toContain('timeout')
  })

  it('queryDns E default port and timeout', async () => {
    const result = await queryDns('127.0.0.1', 'google.com')
    expect(result.ok).toBeTypeOf('boolean')
  })
})

describe('benchServer', () => {
  it('benchServer A every query succeeds', async () => {
    const result = await benchServer(server, ['a.com', 'b.com'], { ...fastOptions, query: answer(10) })
    expect(result).toStrictEqual({ ...server, coldMs: 10, failures: 0, medianMs: 10, successes: 4 })
  })

  it('benchServer B median of the successful queries only', async () => {
    const times = [10, 20, 0, 30]
    let call = 0
    const query: QueryFunction = () => {
      const ms = times[call] ?? 0
      call += 1
      return Promise.resolve({ detail: 'x', ms, ok: ms > 0 })
    }
    const result = await benchServer(server, ['a.com', 'b.com'], { ...fastOptions, query })
    expect(result.medianMs).toBe(20)
    expect(result.coldMs).toBe(10)
    expect(result.successes).toBe(3)
    expect(result.failures).toBe(1)
  })

  it('benchServer G the cold time is the median of the first query of each domain', async () => {
    const times = [100, 5, 300, 5, 200, 5]
    let call = 0
    const query: QueryFunction = () => {
      const ms = times[call] ?? 0
      call += 1
      return Promise.resolve({ detail: 'x', ms, ok: true })
    }
    const result = await benchServer(server, ['a.com', 'b.com', 'c.com'], { ...fastOptions, query })
    expect(result.coldMs).toBe(200)
    expect(result.medianMs).toBe(52.5)
  })

  it('benchServer H no cold time when only the retries answered', async () => {
    let call = 0
    const query: QueryFunction = () => {
      call += 1
      return Promise.resolve({ detail: 'x', ms: 8, ok: call > 1 })
    }
    const result = await benchServer(server, ['a.com'], { ...fastOptions, query })
    expect(result.coldMs).toBeUndefined()
    expect(result.medianMs).toBe(8)
  })

  it('benchServer C a server that never answers is abandoned, the skipped queries are failures', async () => {
    const calls: string[] = []
    const query: QueryFunction = (ip, domain) => {
      calls.push(domain)
      return fail(ip, domain)
    }
    const result = await benchServer(server, defaultDomains, { ...fastOptions, query, testsPerDomain: 3 })
    // the 3 first queries hit the same domain, the 4th one is the first on another domain
    expect(calls).toHaveLength(config.maxConsecutiveFailures + 1)
    expect(new Set(calls).size).toBe(2)
    expect(result.medianMs).toBeUndefined()
    expect(result.coldMs).toBeUndefined()
    expect(result.successes).toBe(0)
    expect(result.failures).toBe(defaultDomains.length * 3)
  })

  it('benchServer D a server answering at least once is never abandoned', async () => {
    let call = 0
    const query: QueryFunction = () => {
      call += 1
      return Promise.resolve({ detail: 'x', ms: 5, ok: call === 1 })
    }
    const result = await benchServer(server, ['a.com', 'b.com', 'c.com'], { ...fastOptions, query, testsPerDomain: 2 })
    expect(call).toBe(6)
    expect(result.successes).toBe(1)
    expect(result.failures).toBe(5)
  })

  it('benchServer E every query is reported', async () => {
    const infos: QueryInfo[] = []
    await benchServer(server, ['a.com'], { ...fastOptions, onQuery: info => infos.push(info), query: answer(7) })
    const summary = infos.map(info => [info.domain, info.index, info.total, info.result.ms])
    expect(summary).toStrictEqual([
      ['a.com', 1, 2, 7],
      ['a.com', 2, 2, 7],
    ])
    expect(infos[0]?.server).toStrictEqual(server)
  })

  it('benchServer F the pause between the queries is respected', async () => {
    const start = performance.now()
    await benchServer(server, ['a.com'], { ...fastOptions, pauseMs: 50, query: answer(1) })
    expect(performance.now() - start).toBeGreaterThanOrEqual(90)
  })
})

describe('formatting', () => {
  it('center A', () => {
    expect(center('ab', 6)).toBe('  ab  ')
    expect(center('abc', 6)).toBe(' abc  ')
    expect(center('toolong', 3)).toBe('toolong')
  })

  it('rankResults A fastest first, the servers without answer last', () => {
    const ranked = rankResults([serverResult('slow', 90), serverResult('dead', undefined, 3), serverResult('fast', 5), serverResult('mid', 40)])
    expect(ranked.map(item => item.name)).toStrictEqual(['fast', 'mid', 'slow', 'dead'])
  })

  it('formatServerLine A answered', () => {
    const line = stripVTControlCharacters(formatServerLine(serverResult('Google', 12, 1, 80)))
    expect(line).toBe('Google (1.2.3.4) median 12 ms, cold 80 ms (3 successful queries, 1 failures)')
  })

  it('formatServerLine B no answer', () => {
    const line = stripVTControlCharacters(formatServerLine(serverResult('Google', undefined, 3)))
    expect(line).toBe('Google (1.2.3.4) failed, no answer (3 failures)')
  })

  it('formatTable A ranked, then the servers without answer', () => {
    const results = [serverResult('d', 40), serverResult('dead', undefined, 33), serverResult('a', 5), serverResult('b', 10, 2), serverResult('c', 20)]
    const lines = plain(formatTable(results))
    expect(lines).toHaveLength(7)
    expect(lines[0]).toContain('DNS Provider')
    expect(lines[2]).toContain('1   a')
    expect(lines[3]).toContain('2   b')
    expect(lines[4]).toContain('3   c')
    expect(lines[5]).toContain('4   d')
    expect(lines[6]).toContain('-   dead')
    expect(lines[6]).toContain('failed')
    expect(lines[6]).toContain('33')
    expect(lines[2]).toContain('5 ms')
    const widths = lines.map(line => line.length)
    expect(new Set(widths).size).toBe(1)
  })

  it('formatTable B colors the podium', () => {
    const lines = formatTable([serverResult('a', 5), serverResult('b', 10), serverResult('c', 20), serverResult('d', 40), serverResult('dead', undefined, 1)])
    expect(lines[2]).not.toBe(stripVTControlCharacters(lines[2] ?? ''))
    expect(lines[5]).toContain('d')
  })

  it('formatMs A', () => {
    expect(formatMs(12.4)).toBe('12 ms')
    expect(formatMs(0)).toBe('0 ms')
    expect(formatMs()).toBe('-')
  })

  it('diagnose A nothing to say when the servers answer', () => {
    expect(diagnose([serverResult(localDnsName, 5), serverResult('a', 10), serverResult('b', undefined, 3)])).toBeUndefined()
    expect(diagnose([])).toBeUndefined()
  })

  it('diagnose B nothing answered', () => {
    expect(diagnose([serverResult(localDnsName, undefined, 3), serverResult('a', undefined, 3)])).toContain('No DNS server answered')
  })

  it('diagnose C only the local DNS answered', () => {
    expect(diagnose([serverResult(localDnsName, 5), serverResult('a', undefined, 3), serverResult('b', undefined, 3)])).toContain('block the DNS queries')
  })

  it('diagnose D the local DNS alone is not blocked', () => {
    expect(diagnose([serverResult(localDnsName, 5)])).toBeUndefined()
  })

  it('diagnose E the local DNS is not in the list', () => {
    expect(diagnose([serverResult('a', 5), serverResult('b', undefined, 3)])).toBeUndefined()
  })

  it('formatBanner A', () => {
    const banner = formatBanner('9.9')
    invariant(
      banner.some(line => line.includes('Starting dnsBench v9.9')),
      'title missing',
    )
    expect(banner.at(-1)).toBe('')
  })

  it('describePlan A', () => {
    expect(describePlan(13, { domains: ['a.com'], testsPerDomain: 1 })).toBe('Testing 13 DNS servers with 1 domain, 1 time(s) each...')
    expect(describePlan(2, { domains: ['a.com', 'b.com'], testsPerDomain: 3 })).toBe('Testing 2 DNS servers with 2 domains, 3 time(s) each...')
  })
})
