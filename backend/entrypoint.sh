#!/bin/sh
set -eu
for kept in blobs:/data/blobs backup:/backup wal:/wal; do
	if [ ! -w "${kept#*:}" ]; then
		echo "${kept#*:} is not writable by uid $(id -u): create volumes/${kept%%:*} owned by it" >&2
		exit 1
	fi
done
fenced=0
python manage.py standby fence || fenced=$?
# A replaced installation's server waits, unhealthy, for ponistra standby: ended, Docker would start
# it again without end. Any other command, and any other failure of the fence, ends.
if [ "$fenced" = 3 ] && [ "${1:-}" = uvicorn ]; then
	exec sleep infinity
fi
# A standby's server waits loaded for its database to be promoted.
if [ "$fenced" = 4 ] && [ "${1:-}" = uvicorn ]; then
	exec python -m config.warm "$@"
fi
[ "$fenced" = 0 ] || exit "$fenced"
python manage.py migrate --noinput
exec "$@"
