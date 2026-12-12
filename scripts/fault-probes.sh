#!/usr/bin/env sh
# The fault probes of a standby pair (AL5), each measured second by second and each undone by a
# timer set on the machine before anything is cut, so that a probe ends by itself even when this
# script or its connection dies. Run only in a window the owner approved, on a quiet pair: no
# restart, update or handover under way.
#
#   scripts/fault-probes.sh plan                    reads the pair and says what each probe would do; changes nothing
#   scripts/fault-probes.sh guest <host> [minutes]  a probe guest made on the host, its init killed, started again after `minutes` (8)
#   scripts/fault-probes.sh link <host> [minutes]   the host's agent cut off Ponistra for `minutes` (8); the agent and its watch work on
#   scripts/fault-probes.sh ponistra [minutes]      the primary's backend stopped for `minutes` (9); its database stays up
#
# What goes down, how it comes back, how long:
#   guest     only the guest `proba`, made for this; `incus start proba` by a timer on the host;
#             fault expected 2 to 4 min after the fall, over within 1 min of the start.
#   link      what Ponistra shows and does of that server (its pages, its guests' faults are held);
#             the server, its guests, the router pair and the watch run on. The nft table
#             `ponistra_probe` is deleted by a timer on the host and the agent dials again; fault
#             expected about 2 min after the link falls (the link falls once its pings time out).
#   ponistra  Ponistra for everyone (pages, mail, sync), every machine's link; the database, the
#             standby and the keeper stay, so nothing is handed over. `docker compose start backend`
#             by a timer in the primary's guest. Telegram comes from the servers' own watch after 5
#             min without an answer, and again once Ponistra answers; the outside monitor
#             (healthchecks.io) tells by its own grace, read there by hand.
#
# The hosts are reached as root over ssh by the names in PAIR (`host:guest`, the guest that holds
# the installation). Times are of Europe/Zagreb. The measurement is kept in a file named at the end.
set -eu

PAIR=${PONISTRA_PROBE_PAIR:-"prd:ponistra dev:ponistra-standby"}
PLACE=/mnt/docker/ponistra
KEPT=volumes/keeper
ZONE=Europe/Zagreb
GUEST=proba
TABLE=ponistra_probe
UNIT=ponistra-probe-return
AGENT=system.slice/ponistra-agent.service
# How long the measurement goes on after what was cut is due back.
AFTER=6

fail() {
	echo "fault-probes: $1" >&2
	exit 1
}

now() {
	TZ=$ZONE date +%H:%M:%S
}

on() {
	to=$1
	shift
	ssh -o BatchMode=yes -o ConnectTimeout=10 "root@$to" "$@"
}

guest_of() {
	for each in $PAIR; do
		[ "${each%%:*}" != "$1" ] || echo "${each#*:}"
	done
}

# Runs SQL from stdin on the Postgres of the installation in the host's guest.
sql() {
	on "$1" "incus exec $(guest_of "$1") -- sh -c 'cd $PLACE && docker compose exec -T postgres psql -U ponistra -XAtq'"
}

# The host whose installation is the primary; both must answer, one as each.
primary() {
	found=
	following=0
	for each in $PAIR; do
		node=${each%%:*}
		recovering=$(echo "SELECT pg_is_in_recovery()" | sql "$node") || fail "the Postgres on $node does not answer"
		case $recovering in
		f) [ -z "$found" ] || fail "both installations say they are the primary"
			found=$node ;;
		t) following=$((following + 1)) ;;
		*) fail "the Postgres on $node answered '$recovering'" ;;
		esac
	done
	[ -n "$found" ] && [ "$following" = 1 ] || fail "the pair is not one primary and one standby"
	echo "$found"
}

# One line a second: the machines' links and starts, the faults of the machines and of health, and
# the number of the last Telegram message Ponistra queued, which counts one sent within the second.
QUERY="SELECT to_char(clock_timestamp() AT TIME ZONE '$ZONE', 'HH24:MI:SS'),
  (SELECT coalesce(string_agg(name || ' ' || coalesce('linked ' || to_char(connected_at AT TIME ZONE '$ZONE', 'HH24:MI:SS'), 'away'), ', ' ORDER BY name), '') FROM computers_computer WHERE left_at IS NULL),
  (SELECT coalesce(string_agg(source || ' ' || kind || ' ' || name || coalesce(' ' || (detail->>'guest'), '') || ' since ' || to_char(since AT TIME ZONE '$ZONE', 'HH24:MI:SS') || coalesce(' raised ' || to_char(raised_at AT TIME ZONE '$ZONE', 'HH24:MI:SS'), ' not raised'), ', ' ORDER BY id), 'no faults') FROM health_problem),
  'telegram ' || (SELECT last_value FROM push_telegrammessage_id_seq) || ' waiting ' || (SELECT count(*) FROM push_telegrammessage)"

state() {
	echo "$QUERY" | sql "$1"
}

# Follows the primary's database for `$2` seconds into the log, a line a second.
followed() {
	printf '%s\n\\watch interval=1 count=%s\n' "$QUERY" "$2" | sql "$1" | sed 's/^/db   /' >>"$LOG" &
}

# Follows a host's own watch of Ponistra and of the other server, which sends its own Telegram.
watched() {
	on "$1" "timeout $2 sh -c 'while :; do printf \"%s \" \"\$(TZ=$ZONE date +%H:%M:%S)\"; tr -d \" \\n\" </var/lib/ponistra-agent/watch.json; echo; sleep 2; done'" |
		sed "s/^/watch $1 /" >>"$LOG" &
}

said() {
	line="act  $(now) $1"
	echo "$line" | tee -a "$LOG"
}

# The log with each line that says the same as the one before of its kind left out: what changed, when.
told() {
	echo
	echo "What changed, when:"
	awk '{
		kind = $1 == "watch" ? $1 " " $2 : $1
		rest = $0
		sub(/^[a-z]+ +([a-z0-9-]+ )?[0-9:]+[| ]/, "", rest)
		if ($1 == "act" || last[kind] != rest) print
		last[kind] = rest
	}' "$LOG"
	echo
	echo "Every second of it: $LOG"
}

approved() {
	echo
	echo "$1"
	[ "${PONISTRA_PROBE_YES:-}" = "$2" ] && return 0
	[ -t 0 ] || fail "no terminal to confirm on; the owner's approval names PONISTRA_PROBE_YES=$2"
	printf 'Type %s to go on: ' "$2"
	read -r answer
	[ "$answer" = "$2" ] || fail "nothing was done"
}

quiet() {
	lead=$1
	echo "The primary is on $lead. Now:"
	state "$lead" | tr '|' '\n' | sed 's/^/  /'
	for each in $PAIR; do
		node=${each%%:*}
		inside=${each#*:}
		! on "$node" "incus exec $inside -- test -e $PLACE/$KEPT/handed" || fail "a handover is under way on $node"
		! on "$node" "incus exec $inside -- systemctl -q is-active $UNIT.timer" || fail "a probe's timer still waits in the guest on $node"
		! on "$node" "systemctl -q is-active $UNIT.timer" || fail "a probe's timer still waits on $node"
		! on "$node" "nft list table inet $TABLE" >/dev/null 2>&1 || fail "the table $TABLE of an earlier probe still stands on $node"
	done
}

measured() {
	LOG=${TMPDIR:-/tmp}/fault-probe-$1-$(TZ=$ZONE date +%Y%m%d-%H%M%S).log
	: >"$LOG"
}

plan() {
	lead=$(primary)
	quiet "$lead"
	for each in $PAIR; do
		node=${each%%:*}
		[ "$node" = "$lead" ] && role=primary || role=standby
		home=$(homes "$node")
		echo "$node: guest ${each#*:}, the $role; its agent's link goes to ${home:-nowhere now}"
	done
	echo "guest <host>: makes $GUEST on the host, kills its init, a timer starts it again"
	echo "link <host>: drops what the host's agent sends to its Ponistra address, port 443; a timer deletes the table"
	echo "ponistra: stops the backend in the guest on $lead; a timer there starts it again"
}

# The addresses the host's agent holds its link to Ponistra at.
homes() {
	on "$1" "ss -Htnp state established '( dport = :443 )' | grep ponistra-agent | awk '{print \$4}' | sed 's/:443\$//' | sort -u" | tr '\n' ' ' | sed 's/ $//'
}

probe_guest() {
	host=$1
	minutes=${2:-8}
	[ -n "$(guest_of "$host")" ] || fail "$host is not of the pair: $PAIR"
	lead=$(primary)
	quiet "$lead"
	on "$host" "incus info $GUEST" >/dev/null 2>&1 && fail "a guest $GUEST already stands on $host"
	image=${PONISTRA_PROBE_IMAGE:-$(on "$host" "incus image list -f csv -c ft" | awk -F, '$2 == "CONTAINER" {print $1; exit}')}
	[ -n "$image" ] || fail "$host keeps no container image to make $GUEST from; PONISTRA_PROBE_IMAGE names one"
	approved "On $host: a guest $GUEST from the image $image, its init killed, started again by a timer after $minutes min, deleted at the end. Nothing else goes down." "guest:$host"
	measured guest
	on "$host" "incus launch $image $GUEST -c boot.autostart=true" >/dev/null
	said "$GUEST made on $host; waiting until Ponistra has seen it run"
	until=$(($(date +%s) + 300))
	while ! echo "SELECT 1 FROM computers_computer WHERE left_at IS NULL AND running ? '$GUEST'" | sql "$lead" | grep -q 1; do
		[ "$(date +%s)" -lt "$until" ] || {
			on "$host" "incus delete -f $GUEST"
			fail "Ponistra did not see $GUEST run within 5 min; it is deleted and nothing was measured"
		}
		sleep 5
	done
	followed "$lead" $(((minutes + AFTER) * 60))
	sleep 3
	on "$host" "systemd-run --quiet --unit=$UNIT --on-active=${minutes}m incus start $GUEST" || {
		on "$host" "incus delete -f $GUEST"
		fail "the timer that starts $GUEST again could not be set; it is deleted and nothing fell"
	}
	on "$host" "kill -9 \$(incus info $GUEST | awk '\$1 == \"PID:\" {print \$2}')"
	said "$GUEST fell on $host; it starts again at about $(TZ=$ZONE date -d "+$minutes min" +%H:%M:%S)"
	wait
	on "$host" "incus delete -f $GUEST"
	said "$GUEST deleted"
	told
}

probe_link() {
	host=$1
	minutes=${2:-8}
	[ -n "$(guest_of "$host")" ] || fail "$host is not of the pair: $PAIR"
	lead=$(primary)
	quiet "$lead"
	home=$(homes "$host")
	[ -n "$home" ] || fail "the agent on $host holds no link now"
	case $home in *" "*) fail "the agent on $host holds links to more than one address: $home" ;; esac
	rules="table inet $TABLE { chain out { type filter hook output priority 0; policy accept; socket cgroupv2 level 2 \"$AGENT\" ip daddr $home tcp dport 443 drop; }; }"
	echo "$rules" | on "$host" "nft -c -f -" || fail "$host does not take the rule; nothing was cut"
	approved "On $host: what its agent sends to $home:443 is dropped for $minutes min, then a timer deletes the table $TABLE. Ponistra shows $host as away and holds its guests' faults; the server, its guests, the router pair and its watch run on." "link:$host"
	measured link
	followed "$lead" $(((minutes + AFTER) * 60))
	sleep 3
	on "$host" "systemd-run --quiet --unit=$UNIT --on-active=${minutes}m nft delete table inet $TABLE" ||
		fail "the timer that deletes the table could not be set; nothing was cut"
	echo "$rules" | on "$host" "nft -f -" || {
		on "$host" "systemctl stop $UNIT.timer"
		fail "the table could not be made; nothing was cut"
	}
	said "the agent on $host is cut off $home:443; the table goes at about $(TZ=$ZONE date -d "+$minutes min" +%H:%M:%S)"
	wait
	on "$host" "nft list table inet $TABLE" >/dev/null 2>&1 && said "THE TABLE STILL STANDS on $host: nft delete table inet $TABLE" || said "the table is gone from $host"
	told
}

probe_ponistra() {
	minutes=${1:-9}
	lead=$(primary)
	quiet "$lead"
	inside=$(guest_of "$lead")
	approved "In the guest $inside on $lead: the backend stops for $minutes min, then a timer there starts it. Ponistra answers nobody and every machine's link falls; the database, the standby and the keeper stay, so nothing is handed over. Each server's watch sends its own Telegram after 5 min." "ponistra"
	measured ponistra
	seconds=$(((minutes + AFTER) * 60))
	followed "$lead" "$seconds"
	for each in $PAIR; do
		watched "${each%%:*}" "$seconds"
	done
	sleep 3
	on "$lead" "incus exec $inside -- systemd-run --quiet --unit=$UNIT --on-active=${minutes}m --working-directory=$PLACE docker compose start backend" ||
		fail "the timer that starts the backend could not be set; nothing was stopped"
	on "$lead" "incus exec $inside -- sh -c 'cd $PLACE && docker compose stop backend'" >/dev/null 2>&1 || {
		on "$lead" "incus exec $inside -- sh -c 'systemctl stop $UNIT.timer; cd $PLACE && docker compose start backend'"
		fail "the backend did not stop in order; it is started again"
	}
	said "the backend on $lead is stopped; it starts again at about $(TZ=$ZONE date -d "+$minutes min" +%H:%M:%S)"
	wait
	said "the backend on $lead: $(on "$lead" "incus exec $inside -- sh -c 'cd $PLACE && docker compose ps --format \"{{.Status}}\" backend'")"
	[ "$(primary)" = "$lead" ] && said "the primary is still on $lead" || said "THE PRIMARY MOVED"
	told
}

case ${1:-} in
plan) plan ;;
guest) [ $# -ge 2 ] || fail "usage: scripts/fault-probes.sh guest <host> [minutes]"
	probe_guest "$2" "${3:-}" ;;
link) [ $# -ge 2 ] || fail "usage: scripts/fault-probes.sh link <host> [minutes]"
	probe_link "$2" "${3:-}" ;;
ponistra) probe_ponistra "${2:-}" ;;
*) fail "usage: scripts/fault-probes.sh plan | guest <host> [minutes] | link <host> [minutes] | ponistra [minutes]" ;;
esac
