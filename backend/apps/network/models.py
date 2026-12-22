from django.conf import settings
from django.db import models


class Dns(models.Model):
    """Where Cloudflare keeps the names pointing straight at the installation (DIRECT_NAMES), the
    token of their zone that keeps them on its public address as it changes, in one row. The token
    is sealed with the installation's secret, of which only its last four characters are shown
    again; `error` is what Cloudflare answered at the last look, empty while the names follow."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    token = models.BinaryField(default=bytes)
    hint = models.CharField(max_length=4, blank=True)
    error = models.TextField(blank=True)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    changed_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_network_dns")]

    def __str__(self) -> str:
        return f"…{self.hint}" if self.hint else "none"


class Tunnel(models.Model):
    """A VPN tunnel of the installation, kept up by the service `tunnel`, through which what
    stands behind it is reached (D54). What lets it in, WireGuard's configuration or SoftEther's
    password, is sealed with the installation's secret; `shown` is what the settings show of it.
    `state`, `error` and `detail` are what the service told at its last change, `address` the
    installation's own on the far side, `since` when the state last changed."""

    class Kind(models.TextChoices):
        WIREGUARD = "wireguard"
        SOFTETHER = "softether"

    class State(models.TextChoices):
        CONNECTING = "connecting"
        UP = "up"
        FAILED = "failed"
        OFF = "off"
        # The service itself does not answer.
        UNREACHED = "unreached"

    name = models.CharField(max_length=150, unique=True)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    enabled = models.BooleanField(default=True)
    shown = models.JSONField(default=dict)
    sealed = models.BinaryField(default=bytes)
    state = models.CharField(max_length=16, choices=State.choices, default=State.CONNECTING)
    error = models.CharField(max_length=32, blank=True)
    detail = models.TextField(blank=True)
    address = models.CharField(max_length=64, blank=True)
    since = models.DateTimeField(null=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    changed_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return self.name


class RouterDraft(models.Model):
    """A private proposal with no membership, delivery or routing side effects."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    model = models.JSONField()
    observations = models.JSONField()
    revision = models.PositiveIntegerField(default=1)

    def __str__(self):
        return self.model["name"]


class Site(models.Model):
    """A site's network (N2): one document in `model` of what its machines running Ponistra OS
    make of it, ports, segments, devices, names, services and forwards, floating addresses and
    witnesses (`sites.checked` gives its shape). Nothing is edited on a machine: each gets the
    whole of it at every change and every link (`sites.sent`) and runs on the last one while
    Ponistra is away. `revision` grows with every change; the public zone's token is `Dns`'s,
    and `tunnel` is the secret of the site's Cloudflare tunnel, sealed (its account and id stand
    in `model`); `pair` is the secret its two routers know each other by, sealed, made once the
    site has a second router and never shown; `unpointed` the names Cloudflare's DNS did not
    point at it after the last change, as `sites.pointed` gives them."""

    name = models.CharField(max_length=150, unique=True)
    model = models.JSONField(default=dict)
    daily_at = models.DateTimeField(null=True)
    revision = models.PositiveIntegerField(default=1)
    tunnel = models.BinaryField(default=bytes)
    pair = models.BinaryField(default=bytes)
    unpointed = models.JSONField(default=list)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    changed_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Delivery(models.Model):
    """What a machine of a site holds of it: the revision it last took and what it refused the
    newest with. A machine behind its site without a refusal is yet to take it: it is away, or
    proves the model before, and `sites.spread` sends it again once that is proved."""

    site = models.ForeignKey(Site, on_delete=models.DB_CASCADE, related_name="deliveries")
    computer = models.ForeignKey(
        "computers.Computer", on_delete=models.DB_CASCADE, related_name="+"
    )
    revision = models.PositiveIntegerField(default=0)
    error = models.CharField(max_length=500, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("site", "computer"), name="one_delivery_per_machine")
        ]

    def __str__(self) -> str:
        return f"{self.site_id}/{self.computer_id}@{self.revision}"


class Speed(models.Model):
    """One test of a site's internet, run by its active router through its WAN (MR9): speeds in
    bytes per second, the latency in milliseconds, or why it failed."""

    site = models.ForeignKey(Site, on_delete=models.DB_CASCADE, related_name="speeds")
    computer = models.ForeignKey(
        "computers.Computer", on_delete=models.DB_CASCADE, related_name="+"
    )
    at = models.DateTimeField()
    down = models.FloatField(default=0)
    up = models.FloatField(default=0)
    latency = models.FloatField(default=0)
    servers = models.JSONField(null=True)
    error = models.CharField(max_length=500, blank=True)

    class Meta:
        ordering = ("-at",)
        indexes = [models.Index(fields=("site", "-at"), name="speed_site_at")]

    def __str__(self) -> str:
        return f"{self.site_id}@{self.at:%Y-%m-%d %H:%M}"


class Printer(models.Model):
    """A device of a site's network once found answering as a printer, by its MAC, so that one
    gone from the network is still known for one (F4-9)."""

    site = models.ForeignKey(Site, on_delete=models.DB_CASCADE, related_name="printers")
    mac = models.CharField(max_length=17)

    class Meta:
        ordering = ["pk"]
        constraints = [models.UniqueConstraint(fields=["site", "mac"], name="one_printer_per_mac")]

    def __str__(self) -> str:
        return f"{self.site_id}/{self.mac}"


class Connector(models.Model):
    """A site's link to the system its maker manages switches and access points with (MR4), one
    per controller, read and driven through its API with a secret sealed with the installation's
    secret, of which the last four characters are shown again. `certificate` is the system's
    own, taken when it is joined and the only one trusted after, as such a system stands on the
    site's LAN without a name a public authority would sign. `kept` is what the vendor's
    connector keeps of it (such as which of the controller's sites this is); `error` is what went
    wrong at the last look."""

    class Vendor(models.TextChoices):
        UNIFI = "unifi"

    site = models.ForeignKey(Site, on_delete=models.DB_CASCADE, related_name="connectors")
    vendor = models.CharField(max_length=16, choices=Vendor.choices)
    address = models.CharField(max_length=300)
    secret = models.BinaryField(default=bytes)
    hint = models.CharField(max_length=4, blank=True)
    certificate = models.TextField(blank=True)
    kept = models.JSONField(default=dict)
    version = models.CharField(max_length=32, blank=True)
    error = models.CharField(max_length=32, blank=True)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    changed_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["site", "address"], name="one_connector_per_address")
        ]

    def __str__(self) -> str:
        return f"{self.vendor} {self.address}"
