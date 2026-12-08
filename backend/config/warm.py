"""The server of a standby: the whole application loaded, waiting for its database to be promoted,
so that a handover costs people seconds. entrypoint.sh runs it in uvicorn's place, with uvicorn's
own command line, while the database is a hot standby's. The process saw the database leave
recovery, so it asks no fence, and the release that last migrated the database is its own, so it
migrates nothing; on another release's database it waits on, for ponistra promote makes its
container anew."""

import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib import import_module
from logging import getLogger
from threading import Thread

LOOK = 0.3
PORT = 8030

log = getLogger(__name__)


class Waiting(BaseHTTPRequestHandler):
    """Docker's health check finds a server that waits as it should; anyone else finds none."""

    def do_GET(self):
        self.send_response(200 if self.path == "/api/ping" else 503)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, format, *args):
        pass


def promoted() -> None:
    from django.db import DatabaseError, connection

    from apps.backups.models import Migrated
    from apps.core.views import shipped

    told = ""
    while True:
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_is_in_recovery()")
                (recovering,) = cursor.fetchone()
            if not recovering:
                version = Migrated.objects.get().version
                if version == shipped():
                    return
                if version != told:
                    log.error("warm: the promoted database is of release %s", version)
                    told = version
        except DatabaseError:
            connection.close()
        time.sleep(LOOK)


def pointed() -> None:
    """The installation's names led here at once; ponistra promote does it again once all runs, and
    tells which are left."""
    from django.db import connection

    from apps.network import address

    try:
        address.taken()
    except Exception:
        log.exception("warm: the installation's names could not be pointed here")
    finally:
        connection.close()


def main() -> None:
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Waiting)
    Thread(target=server.serve_forever, daemon=True).start()
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    import_module("config.asgi")

    import uvicorn
    from django.conf import settings
    from django.db import connection

    import_module(settings.ROOT_URLCONF)
    promoted()
    connection.close()
    connection.close_pool()
    server.shutdown()
    server.server_close()
    Thread(target=pointed, daemon=True).start()
    sys.argv = sys.argv[1:]
    uvicorn.main()


if __name__ == "__main__":
    main()
