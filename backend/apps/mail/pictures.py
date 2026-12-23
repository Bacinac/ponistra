"""The images a message's HTML shows that are what it says rather than decoration. A picture
pasted into a message goes on, quoted or forwarded, into a few conversations at most; a logo or a
signature's picture shows the same bytes in the mail of many."""

import mimetypes

from .models import Attachment, Message
from .sending import ANSWERED, FORWARDED

# The conversations an image of the owner's mail shows in from which on it is decoration.
DECORATION = 4


def topic(subject: str) -> str:
    """The conversation a subject belongs to: the subject without its replies' and forwards'
    prefixes."""
    while prefixed := ANSWERED.match(subject) or FORWARDED.match(subject):
        subject = subject[prefixed.end() :]
    return subject.strip().casefold()


def decoration(owner_id: int, blob_id: str) -> bool:
    shown = Message.objects.filter(owner_id=owner_id, files__blob_id=blob_id, files__inline=True)
    topics = set()
    for subject in shown.values_list("subject", flat=True).distinct().iterator():
        topics.add(topic(subject))
        if len(topics) >= DECORATION:
            return True
    return False


def name(file: Attachment) -> str:
    """The file's own name, else one an image without a name takes from its part and type."""
    return file.name or f"image-{file.part}{mimetypes.guess_extension(file.type) or ''}"


def listed(file: Attachment) -> bool:
    """Whether the image the message shows is what it says: an image, and no decoration."""
    return file.blob.media_type.startswith("image/") and not decoration(
        file.message.owner_id, file.blob_id
    )


def content(message: Message) -> list[dict]:
    """The images the message shows that are no decoration, by the part each is under."""
    shown = message.files.select_related("blob", "message").filter(inline=True)
    return [
        {"part": each.part, "name": name(each), "type": each.type, "size": each.blob.size}
        for each in shown.order_by("pk")
        if listed(each)
    ]
