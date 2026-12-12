FROM python:3.14-slim@sha256:f57c4c23b985d95deea5bc5249e2f9c8a512b4cc9d5d3fd31900cbd2f5f0a604 AS base
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_NO_CACHE=1
WORKDIR /app
COPY --from=ghcr.io/astral-sh/uv:0.13.12 /uv /usr/local/bin/uv
# Snapshots: restic, and the Postgres the installation runs, from PostgreSQL's own repository,
# since Debian's is a major version behind it; its server recovers a snapshot in a cluster of its own,
# which needs the locale Postgres's image makes its databases with. OpenSSH speaks SFTP to the
# network's locations (D54), nss_wrapper naming it the user it runs as, whom no passwd lists.
COPY --from=restic/restic:0.20.0 /usr/bin/restic /usr/local/bin/restic
# The pair's address (apps/backups/lan.py): the same ponistra-pair that holds a site's floating
# addresses in Ponistra OS, a static binary with the licences of what it links.
COPY --from=ghcr.io/bacinac/ponistra-pair:0.2.142 /ponistra-pair /usr/local/bin/ponistra-pair
COPY --from=ghcr.io/bacinac/ponistra-pair:0.2.142 /licenses /usr/share/licenses/ponistra-pair
RUN apt-get update \
    && apt-get install -y --no-install-recommends locales postgresql-common openssh-client libnss-wrapper \
    && localedef -i en_US -c -f UTF-8 -A /usr/share/locale/locale.alias en_US.UTF-8 \
    && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
    && sed -ri 's/#(create_main_cluster) .*$/\1 = false/' /etc/postgresql-common/createcluster.conf \
    && apt-get install -y --no-install-recommends postgresql-19 \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.lock ./
# PyICU and python-ldap ship only as source; they build against the system ICU, OpenLDAP and SASL,
# which stay for the runtime.
# numpy builds from source without BLAS: its wheels bundle OpenBLAS with libgfortran (GPL).
RUN apt-get update \
    && apt-get install -y --no-install-recommends libicu76 libicu-dev libldap2 libldap-dev libsasl2-2 libsasl2-dev pkg-config g++ \
    && uv pip install --system --require-hashes --no-deps --no-binary numpy \
        --config-settings-package numpy:setup-args=-Dblas=none \
        --config-settings-package numpy:setup-args=-Dlapack=none \
        --config-settings-package numpy:setup-args=-Dallow-noblas=true \
        -r requirements.lock \
    && apt-get purge -y --auto-remove libicu-dev libldap-dev libsasl2-dev pkg-config g++ \
    && rm -rf /var/lib/apt/lists/*
COPY --from=fonts . /fonts
COPY --from=colors . /colors
COPY --from=schema . /schema
COPY --from=help . /help
COPY --from=i18n . /i18n

# Both keep an idle connection longer than Caddy, which drops its own after two minutes: closed here
# first, it may be just taking a request, which Caddy answers with a 502.
FROM base AS dev
COPY requirements-dev.lock ./
RUN uv pip install --system --require-hashes --no-deps -r requirements-dev.lock
COPY . .
ENTRYPOINT ["./entrypoint.sh"]
CMD ["uvicorn", "config.asgi:application", "--host", "0.0.0.0", "--port", "8030", "--lifespan", "on", "--timeout-graceful-shutdown", "15", "--timeout-keep-alive", "150", "--reload"]

FROM base AS prod
# The tests' fixtures hold real names and messages, and the image is public.
COPY --exclude=**/tests --exclude=**/conftest.py . .
ENTRYPOINT ["./entrypoint.sh"]
CMD ["uvicorn", "config.asgi:application", "--host", "0.0.0.0", "--port", "8030", "--lifespan", "on", "--timeout-graceful-shutdown", "15", "--timeout-keep-alive", "150"]
