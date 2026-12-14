#!/bin/sh
# Installs the minute report of this server's state to Ponistra, which never signs in here.
# Run again it replaces itself; `ponistra-server remove` takes it away.
main() {
	set -eu
	umask 022
	[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)." >&2; exit 1; }
	for each in curl timeout systemctl; do
		command -v "$each" >/dev/null || { echo "$each is missing." >&2; exit 1; }
	done
	[ -d /run/systemd/system ] || { echo "systemd does not run here." >&2; exit 1; }
	mkdir -p /usr/local/sbin
	cat >/usr/local/sbin/ponistra-server <<'SCRIPT'
#!/bin/sh
# Sends this server's state to Ponistra once; `remove` uninstalls. The address is in
# /etc/ponistra-server.conf.
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH LC_ALL=C

if [ "${1:-}" = remove ]; then
	systemctl disable --now ponistra-server.timer ponistra-server-listen.service
	rm -f /etc/systemd/system/ponistra-server.timer /etc/systemd/system/ponistra-server.service \
		/etc/systemd/system/ponistra-server-listen.service \
		/etc/ponistra-server.conf /usr/local/sbin/ponistra-server
	systemctl daemon-reload
	exit
fi

# A command Ponistra asked for, from a fixed list: $2 is what of, $3 the action, $4 the name, run
# only once it has the shape Ponistra checked too. A container of a user's own Docker is
# user/name.
if [ "${1:-}" = run ]; then
	case $2 in
	container) shape='([a-z_][a-z0-9_-]{0,31}/)?[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}' ;;
	unit) shape='[a-zA-Z0-9][a-zA-Z0-9:_.@-]{0,180}\.(service|socket|timer|mount|path|target)' ;;
	*) shape= ;;
	esac
	if [ $# -ne 4 ] || [ -z "$shape" ] || ! printf '%s\n' "$4" | grep -Eqx -- "$shape"; then
		echo "Refused: $*"
		exit 2
	fi
	case $2/$3 in
	container/start | container/stop | container/restart | container/logs)
		name=$4
		case $4 in */*)
			uid=$(id -u -- "${4%%/*}") || exit 1
			DOCKER_HOST="unix:///run/user/$uid/docker.sock"
			export DOCKER_HOST
			name=${4#*/}
			;;
		esac
		if [ "$3" = logs ]; then
			exec docker logs --tail 500 --timestamps -- "$name"
		fi
		exec docker "$3" -- "$name"
		;;
	unit/restart) exec systemctl restart -- "$4" ;;
	unit/logs) exec journalctl -u "$4" -n 500 --no-pager -o short-iso ;;
	esac
	echo "Refused: $*"
	exit 2
fi

# Waits at Ponistra for the next command, runs it and sends back how it ended with what it
# printed; Ponistra never connects here.
if [ "${1:-}" = listen ]; then
	base=$(sed -n 's/^url = "\(.*\)"$/\1/p' /etc/ponistra-server.conf)
	[ -n "$base" ] || exit 1
	out=$(mktemp) && cut=$(mktemp) || exit 1
	trap 'rm -f "$out" "$cut"' EXIT
	trap 'exit 0' TERM INT
	while :; do
		asked=$(printf 'url = "%s/commands"\n' "$base" | curl -fsS -K - --max-time 60) || {
			sleep 30
			continue
		}
		[ -n "$asked" ] || continue
		read -r id of action name rest <<-ASKED
			$asked
		ASKED
		case $id in '' | *[!0-9]*) continue ;; esac
		if [ -z "$rest" ]; then
			timeout 120 "$0" run "$of" "$action" "$name" >"$out" 2>&1 </dev/null
			code=$?
		else
			echo "Refused: $asked" >"$out"
			code=2
		fi
		head -c 262144 "$out" >"$cut"
		printf 'url = "%s/commands/%s?code=%s"\n' "$base" "$id" "$code" |
			curl -fsS -o /dev/null -K - -H 'Content-Type: text/plain' --data-binary @"$cut" \
				--max-time 30 --retry 2 --retry-delay 3 || :
	done
fi

# One part of the report: its name, what the command printed and how it ended. What this server
# does not have is left out, so it is never taken for something in order.
part() {
	printf '#ponistra %s\n' "$1"
	shift
	timeout "$longest" "$@" 2>/dev/null </dev/null
	printf '\n#ponistra = %s\n' "$?"
}

has() { command -v "$1" >/dev/null 2>&1; }

# What every Docker of this server says of its containers: root's, and that of each user who runs
# one, told by the user's name. $0 is containers for their state or usage for what they take.
dockers='
told() {
	ids=$(docker ps -aq --no-trunc) || return 1
	[ -n "$ids" ] || return 0
	if [ "$0" = usage ]; then
		docker stats --no-stream --format "$1/{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}"
	else
		docker inspect --type container --format "$1{{.Name}}|{{.State.Status}}|{{.State.ExitCode}}|{{.State.OOMKilled}}|{{if .State.Health}}{{.State.Health.Status}}{{end}}|{{.HostConfig.RestartPolicy.Name}}|{{index .Config.Labels \"com.docker.compose.project\"}}|{{index .Config.Labels \"com.docker.compose.oneoff\"}}" $ids
	fi || [ "$ids" != "$(docker ps -aq --no-trunc)" ]
}
code=0 rootless= asked=
for socket in /run/user/*/docker.sock; do
	[ -S "$socket" ] || continue
	rootless=yes
	(export DOCKER_HOST="unix://$socket" && said=$(told "$(stat -c %U "$socket")") && printf "%s\n" "$said") &
	asked="$asked $!"
done
# Where users run Docker of their own, the one of root may be off on purpose.
if [ -z "$rootless" ] || systemctl -q is-enabled docker.service docker.socket || systemctl -q is-active docker.service; then
	told "" || code=1
fi
for each in $asked; do wait "$each" || code=1; done
exit $code'

report() {
	longest=10
	part version echo 3
	part host uname -n
	part kernel uname -r
	part system cat /etc/os-release
	part uptime cat /proc/uptime
	part load cat /proc/loadavg
	part cpu grep '^cpu' /proc/stat
	part memory cat /proc/meminfo
	part network cat /proc/net/dev
	part io cat /proc/diskstats
	part disks df -lkPT
	if has systemd-detect-virt; then part container sh -c 'systemd-detect-virt --container || :'; fi
	if [ -r /proc/spl/kstat/zfs/arcstats ]; then part arc cat /proc/spl/kstat/zfs/arcstats; fi
	if [ -r /proc/mdstat ]; then part arrays cat /proc/mdstat; fi
	if has zpool && [ -e /dev/zfs ]; then part pools zpool list -Hp -o name,size,allocated,health; fi
	part units systemctl list-units --state=failed --plain --no-legend --no-pager --full
	if [ -e /run/reboot-required ]; then
		part restart echo yes
	elif [ -e /usr/share/update-notifier/notify-reboot-required ] ||
		[ -e /etc/kernel/postinst.d/unattended-upgrades ]; then
		part restart echo no
	elif has needs-restarting; then
		part restart sh -c 'needs-restarting -r >/dev/null; case $? in 0) echo no ;; 1) echo yes ;; *) exit 2 ;; esac'
	fi
	if has docker; then
		part containers sh -c "$dockers" containers
		# Docker measures for a while, longer the more containers there are.
		longest=30
		part usage sh -c "$dockers" usage
	fi
}

report | curl -fsS -o /dev/null -K /etc/ponistra-server.conf -H 'Content-Type: text/plain' \
	--data-binary @- --max-time 15 --retry 2 --retry-delay 3 --retry-connrefused
SCRIPT
	chmod 755 /usr/local/sbin/ponistra-server
	(umask 077 && echo 'url = "@ADDRESS@"' >/etc/ponistra-server.conf)
	chmod 600 /etc/ponistra-server.conf
	cat >/etc/systemd/system/ponistra-server.service <<'UNIT'
[Unit]
Description=Report of this server's state to Ponistra
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/ponistra-server
TimeoutStartSec=180
Nice=10
NoNewPrivileges=yes
ProtectSystem=full
UNIT
	cat >/etc/systemd/system/ponistra-server.timer <<'UNIT'
[Unit]
Description=Report of this server's state to Ponistra every minute

[Timer]
OnCalendar=*-*-* *:*:00
AccuracySec=1s

[Install]
WantedBy=timers.target
UNIT
	cat >/etc/systemd/system/ponistra-server-listen.service <<'UNIT'
[Unit]
Description=Commands from Ponistra to this server, asked for from here
Wants=network-online.target
After=network-online.target

[Service]
ExecStart=/usr/local/sbin/ponistra-server listen
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=full
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
UNIT
	systemctl daemon-reload
	systemctl enable --now ponistra-server.timer
	systemctl enable ponistra-server-listen.service
	systemctl restart ponistra-server-listen.service
	/usr/local/sbin/ponistra-server
	echo "This server reports to Ponistra. To remove: sudo ponistra-server remove"
}
main
