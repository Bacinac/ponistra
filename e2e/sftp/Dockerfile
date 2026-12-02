# The SFTP server the backend's tests and the browser's sign in to (D54): OpenSSH, its account
# `sftp` with the password `sftpsftp`, a key it is given in its own ~/.ssh/authorized_keys, and
# forwarding on for a jump through itself.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssh-server \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --shell /bin/sh sftp \
    && echo 'sftp:sftpsftp' | chpasswd \
    && install -d -o sftp -g sftp /home/sftp/files \
    && mkdir -p /run/sshd \
    && ssh-keygen -A
COPY sshd.conf /etc/ssh/sshd_config.d/test.conf
CMD ["/usr/sbin/sshd", "-D", "-e"]
