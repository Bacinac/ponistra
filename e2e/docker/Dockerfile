# The Docker host the backend's tests and the browser's reach (D55): Docker in Docker beside
# OpenSSH, the account `dock` (password `dockdock`, in the group docker) taking the forced command
# the installation shows in its own ~/.ssh/authorized_keys. No registry is reached, so the image
# its stacks run, ponistra/test:1, is made from busybox's files as the daemon starts.
FROM busybox:1.38-musl@sha256:80e38f9a1b39188b8bdb28879178edb322a4402b081a9aedda1924609decd6f6 AS rootfs
FROM docker:29.10-dind@sha256:788c403e819858c41171119a6fa32ac79431d3ea5b50596a9712a5a7db5a1679
RUN apk add --no-cache openssh-server \
    && (getent group docker || addgroup -S docker) \
    && adduser -D -s /bin/sh dock \
    && addgroup dock docker \
    && echo 'dock:dockdock' | chpasswd \
    && install -d -m 700 -o dock -g dock /home/dock/.ssh /home/dock/stacks \
    && ssh-keygen -A
COPY --from=rootfs / /rootfs/
COPY sshd.conf /etc/ssh/sshd_config.d/test.conf
COPY start.sh /start.sh
ENV DOCKER_TLS_CERTDIR=""
HEALTHCHECK --interval=2s --start-period=180s CMD docker image inspect ponistra/test:1 >/dev/null
ENTRYPOINT ["/start.sh"]
