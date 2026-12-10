#!/bin/bash

# =========================================================
# dnsBench - Test and rank DNS servers by speed
# source : https://github.com/tushgaurav/dns-bench
# cSpell:locale en
# =========================================================

VERSION="0.1"

# Terminal colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# DNS test servers
# ["CleanBrowsing"]="185.228.168.168" # no free tier
# ["DNS0.eu"]="193.110.81.0" # closed
declare -A DNS_SERVERS=(
  ["AdGuard"]="94.140.14.14" # 94.140.15.15, 2a10:50c0::ad1:ff, 2a10:50c0::ad2:ff
  ["Cloudflare"]="1.1.1.1" # 2606:4700:4700::1111, 2606:4700:4700::1001
  ["Comodo"]="8.26.56.26"
  ["ControlD"]="76.76.2.0" # 76.76.10.0, 2606:1a40::, 2606:1a40:1::
  ["DNS.SB"]="185.222.222.222"
  ["DNS4EU"]="86.54.11.100"
  ["FDN"]="80.67.169.12" # 80.67.169.40, 2001:910:800::12, 2001:910:800::40
  ["Google"]="8.8.8.8" # 8.8.4.4, 2001:4860:4860::8888, 2001:4860:4860::8844
  ["Level3"]="4.2.2.2"
  ["NextDNS"]="45.90.28.96"
  ["OpenDNS"]="208.67.222.222" # 2620:119:35::35, 2620:119:53::53
  ["Quad9"]="9.9.9.9" # 149.112.112, 2620:fe::fe, 2620:fe::9
)
# in linux go to network settings and check the DNS servers, or run `nmcli dev show | grep DNS` to get the list of DNS servers.
# use this for IPV4 DNS4EU, Comodo, Cloudflare, Google
# 86.54.11.100, 8.26.56.26, 1.1.1.1, 8.8.8.8
# use this for IPV4 DNS4EU, DNS4EU, Cloudflare, Google
# 2a13:1001::86:54:11:100,2a13:1001::86:54:11:200,2606:4700:4700::1111,2001:4860:4860::8888

# Test domains - popular websites
TEST_DOMAINS=(
  "google.com"
  "facebook.com"
  "amazon.com"
  "youtube.com"
  "wikipedia.org"
  "reddit.com"
  "netflix.com"
  "github.com"
  "1337x.to"
  "c411.org"
  "yggreborn.org"
)

TESTS_PER_DOMAIN=3
FAST_MODE=false
DEBUG=false
QUERY_TIMEOUT_MS=2000 # per query, used by the PowerShell fallback
MAX_CONSECUTIVE_FAILURES=3 # give up on a server after this many failed queries in a row

# Parse arguments
for arg in "$@"; do
  if [ "$arg" == "--fast" ]; then
    FAST_MODE=true
    TESTS_PER_DOMAIN=1
    TEST_DOMAINS=("google.com")
  elif [ "$arg" == "--debug" ]; then
    DEBUG=true
  fi
done

# Print a debug line on stderr (only with --debug)
debug() {
  if [ "$DEBUG" == "true" ]; then
    echo -e "\033[0;90m[debug $(date +%H:%M:%S)] $*${NC}" >&2
  fi
}

# Results arrays
declare -A RESULTS
declare -A FAILURES

center() {
  local text="$1"
  local width="$2"
  local len=${#text}
  local pad=$(( (width - len) / 2 ))
  printf "%*s%s%*s" $pad "" "$text" $((width - len - pad)) ""
}

# Print header
print_header() {
  if [ "$DEBUG" != "true" ]; then clear; fi
  echo -e "${BOLD}${BLUE}"
  echo "
      ▌    ▄       ▌
     ▛▌▛▌▛▘▙▘█▌▛▌▛▘▛▌ inspired by github.com/tushgaurav/dns-bench
     ▙▌▌▌▄▌▙▘▙▖▌▌▙▖▌▌ Test and rank DNS servers by speed.
  "
  echo "╔═══════════════════════════════════════════════════════════╗"
  echo "║                   Starting dnsBench v$VERSION                  ║"
  echo "╚═══════════════════════════════════════════════════════════╝"
  echo ""
  private_ip=$(get_private_ip)
  echo -e "${YELLOW}Your Private IP: ${BOLD}${private_ip}${NC}"
  echo ""
  if [ "$FAST_MODE" == "true" ]; then
    echo -e "${YELLOW}Fast mode: Testing ${#DNS_SERVERS[@]} DNS servers with ${#TEST_DOMAINS[@]} domain...${NC}"
  else
    echo -e "${YELLOW}Testing ${#DNS_SERVERS[@]} DNS servers with ${#TEST_DOMAINS[@]} domains...${NC}"
  fi
  echo ""
}

get_private_ip() {
  if command -v ip &> /dev/null; then
    ip addr show | grep "inet " | grep -v "127.0.0.1" | awk '{print $2}' | cut -d"/" -f1 | head -n 1
  elif command -v ipconfig &> /dev/null; then
    # Windows (Git Bash / MSYS / Cygwin)
    ipconfig | grep -i "IPv4" | head -n 1 | sed 's/.*: *//' | tr -d '\r'
  fi
}

# Print the first IPv4 DNS server configured on this machine (nothing if not found)
get_local_dns() {
  local ip=""
  if command -v powershell.exe &> /dev/null && ! command -v nmcli &> /dev/null; then
    # Windows : DNS of the interface holding the default route
    ip=$(powershell.exe -NoProfile -NonInteractive -Command '
      $c = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1
      $c.DNSServer | Where-Object { $_.AddressFamily -eq 2 } | Select-Object -First 1 -ExpandProperty ServerAddresses' 2> /dev/null | tr -d '\r' | head -n 1)
  else
    if command -v nmcli &> /dev/null; then
      ip=$(nmcli dev show 2> /dev/null | grep -m1 'IP4.DNS' | awk '{print $2}')
    fi
    if [ -z "$ip" ] && [ -r /etc/resolv.conf ]; then
      ip=$(grep -m1 '^nameserver' /etc/resolv.conf | awk '{print $2}')
    fi
  fi
  if [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "$ip"
  fi
}

# Add the DNS configured on this machine to the tested servers (unless already in the list)
add_local_dns() {
  local local_ip name
  local_ip=$(get_local_dns)
  if [ -z "$local_ip" ]; then
    debug "local DNS: not detected"
    return
  fi
  for name in "${!DNS_SERVERS[@]}"; do
    if [ "${DNS_SERVERS[$name]}" == "$local_ip" ]; then
      debug "local DNS: $local_ip is already in the list as $name"
      return
    fi
  done
  DNS_SERVERS["Local DNS"]="$local_ip"
  debug "local DNS: $local_ip added as 'Local DNS'"
}

# Windows has no dig : send raw UDP DNS queries from PowerShell (hard timeout per query)
# streams one line per query : "ok|<ms>|<detail>" or "fail|<ms>|<reason>"
query_all_powershell() {
  local ps_script
  read -r -d '' ps_script << 'EOF'
$ErrorActionPreference = "Stop"
$timeout = [int]$env:DNS_TIMEOUT
foreach ($d in $env:DNS_DOMAINS.Split(",")) {
  for ($i = 0; $i -lt [int]$env:DNS_COUNT; $i++) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $udp = $null
    try {
      $udp = New-Object Net.Sockets.UdpClient
      $udp.Client.ReceiveTimeout = $timeout
      $udp.Client.SendTimeout = $timeout
      $udp.Connect($env:DNS_IP, 53)
      $id = Get-Random -Maximum 65535
      $q = New-Object Collections.Generic.List[byte]
      $q.AddRange([byte[]]@(($id -shr 8), ($id -band 255), 1, 0, 0, 1, 0, 0, 0, 0, 0, 0))
      foreach ($label in $d.Split(".")) {
        $q.Add([byte]$label.Length)
        $q.AddRange([Text.Encoding]::ASCII.GetBytes($label))
      }
      $q.AddRange([byte[]]@(0, 0, 1, 0, 1))
      [void]$udp.Send($q.ToArray(), $q.Count)
      $ep = New-Object Net.IPEndPoint([Net.IPAddress]::Any, 0)
      $r = $udp.Receive([ref]$ep)
      $ms = [int]$sw.ElapsedMilliseconds
      $rcode = $r[3] -band 15
      $answers = $r[6] * 256 + $r[7]
      if ($rcode -eq 0 -and $answers -gt 0) { "ok|$ms|answers=$answers" } else { "fail|$ms|rcode=$rcode answers=$answers" }
    } catch {
      $ms = [int]$sw.ElapsedMilliseconds
      $msg = ($_.Exception.Message -replace "[\r\n]+", " ")
      "fail|$ms|$msg"
    } finally {
      if ($udp) { $udp.Close() }
    }
  }
}
EOF
  DNS_IP="$1" DNS_DOMAINS="$(
    IFS=,
    echo "${TEST_DOMAINS[*]}"
  )" DNS_COUNT="$TESTS_PER_DOMAIN" DNS_TIMEOUT="$QUERY_TIMEOUT_MS" \
    powershell.exe -NoProfile -NonInteractive -Command "$ps_script" 2> /dev/null
}

# Print the progress of the current query (overwrites the line, or one line per query in debug mode)
progress() {
  if [ "$DEBUG" == "true" ]; then
    echo -e "$1"
  else
    echo -ne "\r$1     "
  fi
}

test_dns_server() {
  local dns_name=$1
  local dns_ip=$2
  local total_time=0
  local tests_count=0
  local failures=0
  local consecutive_failures=0
  local failed_domains=0
  local last_failed_domain=""
  local queries_done=0
  local queries_total=$((${#TEST_DOMAINS[@]} * TESTS_PER_DOMAIN))
  local server_start=$SECONDS
  local ps_fd=""

  echo -e "${BLUE}Testing ${BOLD}$dns_name${NC} ${BLUE}($dns_ip)...${NC}"

  local use_dig=true
  if ! command -v dig &> /dev/null; then
    use_dig=false
    debug "$dns_name: no dig, using the PowerShell UDP fallback (timeout ${QUERY_TIMEOUT_MS}ms/query)"
    # stream the answers, so the progress is displayed live
    exec {ps_fd}< <(query_all_powershell "$dns_ip")
  fi

  for domain in "${TEST_DOMAINS[@]}"; do
    for ((i = 1; i <= TESTS_PER_DOMAIN; i++)); do
      local status="fail" query_time="" detail=""
      if [ "$use_dig" == "true" ]; then
        local result
        result=$(dig @"$dns_ip" "$domain" +stats 2> /dev/null)
        # Check if the query was successful (at least one answer)
        if echo "$result" | grep -E -q 'ANSWER: [1-9][0-9]*'; then
          # Extract query time (in ms)
          query_time=$(echo "$result" | grep "Query time:" | awk '{print $4}')
          status="ok"
        else
          detail=$(echo "$result" | grep -E "status:|connection timed out|no servers" | head -n 1)
          detail=${detail:-no answer}
        fi
      else
        local line=""
        if IFS= read -r line <&"$ps_fd"; then
          line=${line%$'\r'}
          IFS='|' read -r status query_time detail <<< "$line"
        else
          detail="PowerShell ended early (no output)"
        fi
      fi

      if [ "$status" == "ok" ] && [[ "$query_time" =~ ^[0-9]+$ ]]; then
        total_time=$((total_time + query_time))
        tests_count=$((tests_count + 1))
        consecutive_failures=0
        progress "${YELLOW}Progress: Testing $domain ($i/$TESTS_PER_DOMAIN) - ${query_time}ms${NC}"
        debug "$dns_name $domain ($i/$TESTS_PER_DOMAIN): ok ${query_time}ms ${detail}"
      else
        failures=$((failures + 1))
        consecutive_failures=$((consecutive_failures + 1))
        # domains are tested one after the other, so a new domain in a failure means a new failed domain
        if [ "$domain" != "$last_failed_domain" ]; then
          failed_domains=$((failed_domains + 1))
          last_failed_domain=$domain
        fi
        progress "${RED}Failed: $domain ($i/$TESTS_PER_DOMAIN)${NC}"
        debug "$dns_name $domain ($i/$TESTS_PER_DOMAIN): FAILED after ${query_time:-?}ms - ${detail:-unknown reason}"
      fi
      queries_done=$((queries_done + 1))

      # Give up on a dead server instead of waiting for every timeout, but only once 2 domains failed :
      # a burst of drops on the very first domain does not prove the server is dead
      if [ "$consecutive_failures" -ge "$MAX_CONSECUTIVE_FAILURES" ] && [ "$tests_count" -eq 0 ] && [ "$failed_domains" -ge 2 ]; then
        failures=$((failures + queries_total - queries_done))
        debug "$dns_name: $consecutive_failures failures in a row and no success, skipping the remaining $((queries_total - queries_done)) queries"
        break 2
      fi

      # Small delay between tests
      sleep 0.2
    done
  done

  if [ -n "$ps_fd" ]; then
    exec {ps_fd}<&-
  fi
  debug "$dns_name: done in $((SECONDS - server_start))s, ${tests_count} ok, ${failures} failed"

  echo -ne "\r${GREEN}Completed: Average response time: "

  # Calculate average if we have successful tests
  if [ $tests_count -gt 0 ]; then
    avg_time=$(awk -v t="$total_time" -v n="$tests_count" 'BEGIN { printf "%.2f", t / n }')
    echo -e "${BOLD}${avg_time}ms${NC} (${tests_count} successful queries, ${failures} failures)${NC}"
    RESULTS["$dns_name"]=$avg_time
    FAILURES["$dns_name"]=$failures
  else
    echo -e "${RED}Failed (all queries failed)${NC}"
    FAILURES["$dns_name"]=$failures
  fi
}

# Function to display results
display_results() {
  echo ""
  echo -e "${BOLD}${BLUE}╔═══════════════════════════════════════════════════════════╗"
  echo -e "║                      RESULTS SUMMARY                      ║"
  echo -e "╚═══════════════════════════════════════════════════════════╝${NC}"
  echo ""
  printf "${BOLD}%s%-22s%-18s%s  %s${NC}\n" "$(center Rank 6)" "DNS Provider" "IP Address" "$(center 'Avg Response' 12)" "$(center Failures 8)"
  printf "${BOLD}%s%-22s%-18s%s  %s${NC}\n" "$(center ---- 6)" "--------------------" "----------------" "$(center '------------' 12)" "$(center '--------' 8)"

  # Sort results by speed (lowest first)
  local rank=1
  while IFS= read -r line; do
    dns_name=$(echo "$line" | cut -d'|' -f1)
    avg_time=$(echo "$line" | cut -d'|' -f2)
    dns_ip=${DNS_SERVERS["$dns_name"]}

    # Color coding for results
    if [ $rank -eq 1 ]; then
      color="${GREEN}"
    elif [ $rank -eq 2 ] || [ $rank -eq 3 ]; then
      color="${YELLOW}"
    else
      color="${NC}"
    fi

    local fail_count=${FAILURES["$dns_name"]}
    local formatted_avg
    formatted_avg=$(LC_NUMERIC=C printf "%.0f ms" "$avg_time")
    if [ "$fail_count" -gt 0 ]; then
      printf "${color}%s%-22s%-18s%s${NC}  ${RED}%s${NC}\n" "$(center "$rank" 6)" "$dns_name" "$dns_ip" "$(center "$formatted_avg" 12)" "$(center "$fail_count" 8)"
    else
      printf "${color}%s%-22s%-18s%s${NC}  %s\n" "$(center "$rank" 6)" "$dns_name" "$dns_ip" "$(center "$formatted_avg" 12)" "$(center "$fail_count" 8)"
    fi
    rank=$((rank + 1))
  done < <(for k in "${!RESULTS[@]}"; do echo "$k|${RESULTS[$k]}"; done | sort -t'|' -k2,2n)
}

check_requirements() {
  if ! command -v dig &> /dev/null && ! command -v powershell.exe &> /dev/null; then
    echo -e "${RED}Error: neither 'dig' nor 'powershell.exe' found. Please install dnsutils or bind-utils.${NC}"
    echo "  For Debian/Ubuntu: sudo apt install dnsutils"
    echo "  For CentOS/RHEL: sudo yum install bind-utils"
    exit 1
  fi
}

main() {
  check_requirements
  add_local_dns
  print_header
  debug "bash $BASH_VERSION on $(uname -s), dig: $(command -v dig || echo none), powershell.exe: $(command -v powershell.exe || echo none)"
  debug "${#DNS_SERVERS[@]} servers, ${#TEST_DOMAINS[@]} domains (${TEST_DOMAINS[*]}), ${TESTS_PER_DOMAIN} test(s) per domain, timeout ${QUERY_TIMEOUT_MS}ms, give up after ${MAX_CONSECUTIVE_FAILURES} failures in a row"

  # bash associative arrays have no stable order : test the local DNS first, then the others alphabetically
  local dns_names=()
  if [ -n "${DNS_SERVERS["Local DNS"]}" ]; then
    dns_names+=("Local DNS")
  fi
  while IFS= read -r dns_name; do
    if [ "$dns_name" != "Local DNS" ]; then
      dns_names+=("$dns_name")
    fi
  done < <(printf '%s\n' "${!DNS_SERVERS[@]}" | sort -f)

  for dns_name in "${dns_names[@]}"; do
    test_dns_server "$dns_name" "${DNS_SERVERS[$dns_name]}"
  done

  display_results
}

main

exit 0
