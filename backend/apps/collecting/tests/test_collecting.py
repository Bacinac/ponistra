import io
import secrets
from datetime import date, datetime, timedelta
from decimal import Decimal

import httpx2
import pytest
from asgiref.sync import sync_to_async
from django.utils import timezone
from openpyxl import load_workbook

from apps.actions.models import ActionRun
from apps.ai import installation, model
from apps.ai.tests.recorded import Recorded, message, used
from apps.blobs import store
from apps.collecting import converting, delivering, months, tabling, taking
from apps.collecting.models import UNFILED, Collection, Item, Month
from apps.content import blocks
from apps.core import sealed
from apps.documents.models import Node
from apps.documents.views import created
from apps.exports import xlsx
from apps.mail.models import Account, Attachment, Folder, Message, Role, Unsent
from apps.push import notices
from apps.push.models import Notice
from apps.search.models import BlobPage, BlobText
from apps.users.models import User
from apps.versions import history

pytestmark = pytest.mark.django_db

JSON = "application/json"
PDF = b"%PDF-1.7\n%"
MARTA = [{"name": "Marta", "address": "marta@example.com"}]
RATES = {"USD": "1.2500", "GBP": "0.8000"}


@pytest.fixture(autouse=True)
def asked(monkeypatch):
    """The reference rates the collection asked the central bank for, as currency and the last
    day asked."""
    asked = []

    def answer(request):
        currency = request.url.path.rsplit("/", 1)[1].split(".")[1]
        last = request.url.params["endPeriod"]
        asked.append((currency, last))
        if currency not in RATES:
            return httpx2.Response(404)
        rows = f"KEY,TIME_PERIOD,OBS_VALUE\nx,2026-01-02,9.9\nx,{last},{RATES[currency]}\n"
        return httpx2.Response(200, text=rows)

    monkeypatch.setattr(
        converting, "client", lambda: httpx2.Client(transport=httpx2.MockTransport(answer))
    )
    return asked


@pytest.fixture
def owner():
    return User.objects.create_user("ivo@example.com", "Kamen-Most-Rijeka-71")


@pytest.fixture
def account(owner):
    return Account.objects.create(
        owner=owner,
        address="ivo@example.com",
        username="ivo@example.com",
        secret=sealed.seal("mail", "x"),
        default=True,
    )


@pytest.fixture
def inbox(owner):
    return Folder.objects.get_or_create(owner=owner, role=Role.INBOX)[0]


@pytest.fixture
def browser(client, owner, account):
    client.force_login(owner)
    taking._looked.clear()
    return client


def mail(account, folder, subject, sender, when, *files: tuple[str, bytes, str]):
    pk = secrets.token_hex(8)
    found = Message.objects.create(
        owner=account.owner,
        folder=folder,
        account=account,
        key=pk,
        raw=store.put(io.BytesIO(pk.encode())),
        subject=subject,
        sender={"name": sender.split("@")[0].title(), "address": sender},
        date=when,
        text=f"{subject}, hvala",
        attachments=bool(files),
    )
    for part, (name, data, text) in enumerate(files, start=2):
        blob = store.put(io.BytesIO(data + pk.encode() + name.encode()))
        Attachment.objects.create(
            message=found, blob=blob, part=str(part), name=name, type="application/pdf"
        )
        if text is not None:
            read = BlobText.objects.create(blob=blob, page_count=1, extracted_at=timezone.now())
            BlobPage.objects.create(source=read, number=1, text=text)
    return found


def made(browser, **given):
    fields = {
        "name": "Troškovi za Martu",
        "accounts": [],
        "senders": ["anthropic.com", "cloud.example"],
        "words": ["invoice", "receipt"],
        "attached": True,
        "recognise": False,
        "since": "2026-09-01",
        "to": MARTA,
        "account": None,
        "day": 11,
        "hour": 9,
        "sends": "draft",
        "text": "Pozdrav Marta,\nšaljem troškove.",
        "active": True,
        **given,
    }
    response = browser.post("/api/collections", fields, content_type=JSON)
    return response


def drained():
    while taking.looked() or taking.read_next():
        pass


def at(year, month, day, hour=12):
    return datetime(year, month, day, hour, tzinfo=months.ZONE)


def test_a_collection_takes_the_mail_it_names_into_its_months_folders(browser, account, inbox):
    october = mail(
        account,
        inbox,
        "Your invoice",
        "billing@anthropic.com",
        at(2026, 10, 3),
        ("Invoice-123.pdf", PDF, "Total 20.00 USD"),
    )
    mail(account, inbox, "Invoice", "billing@cloud.example", at(2026, 10, 9))
    mail(account, inbox, "Ručak", "ana@anthropic.com", at(2026, 10, 5), ("menu.pdf", PDF, ""))
    mail(account, inbox, "Receipt", "billing@anthropic.com", at(2026, 8, 30), ("r.pdf", PDF, ""))
    junk = Folder.objects.create(owner=account.owner, role=Role.JUNK, name="Junk")
    mail(account, junk, "Invoice", "x@anthropic.com", at(2026, 10, 4), ("j.pdf", PDF, ""))
    response = made(browser)
    assert response.status_code == 201, response.json()
    collection = Collection.objects.get()
    assert collection.folder.title == "Troškovi za Martu"
    drained()
    item = Item.objects.get()
    assert (item.message, item.state, item.supplier) == (october, Item.State.KEPT, "Billing")
    assert (item.date, item.amount) == (date(2026, 10, 3), None)
    month = Month.objects.get()
    assert (month.month, month.folder.parent, month.folder.title) == (
        date(2026, 10, 1),
        collection.folder,
        "2026-10",
    )
    assert month.past
    files = Node.objects.filter(parent=month.folder)
    assert [(each.title, each.extension) for each in files] == [("2026-10-03 Invoice-123", "pdf")]
    assert item.files == [str(files.get().pk)]
    later = mail(
        account, inbox, "Invoice", "billing@cloud.example", at(2026, 11, 2), ("i.pdf", PDF, "")
    )
    taking.forget(collection.pk)
    drained()
    assert Item.objects.get(message=later).month.month == date(2026, 11, 1)


def test_what_the_collection_is_set_to_is_checked(browser):
    for given, error in [
        ({"name": ""}, "invalid_name"),
        ({"senders": ["nije adresa"]}, "collecting_invalid_senders"),
        ({"to": [{"address": "marta"}]}, "collecting_invalid_to"),
        ({"day": 29}, "collecting_invalid_day"),
        ({"since": "2099-01-01"}, "collecting_invalid_since"),
        ({"accounts": [999]}, "collecting_invalid_accounts"),
        ({"sends": "send", "to": []}, "collecting_no_recipients"),
        ({"language": "de"}, "collecting_invalid_language"),
    ]:
        response = made(browser, **given)
        assert (response.status_code, response.json()["error"]) == (400, error), given
    assert not Collection.objects.exists()
    assert made(browser, language="en").json()["language"] == "en"


def test_recognising_bills_asks_the_owners_leave_and_the_model_reads_each(
    browser, account, inbox, monkeypatch
):
    monkeypatch.setattr(installation, "enabled", lambda: False)
    assert made(browser, recognise=True).json()["error"] == "ai_off"
    monkeypatch.setattr(installation, "enabled", lambda: True)
    assert made(browser, recognise=True).status_code == 428
    bill = {"bill": True, "supplier": "Anthropic, PBC", "date": "2026-10-02"}
    recorded = Recorded(
        message("tool_use", used("u1", "bill", {**bill, "amount": "21.60", "currency": "usd"})),
        message("tool_use", used("u2", "bill", {"bill": False})),
    )
    monkeypatch.setattr(model, "answer", recorded)
    mail(
        account,
        inbox,
        "Your receipt",
        "invoice@pay.example",
        at(2026, 10, 3),
        ("Receipt-1.pdf", PDF, "Anthropic, PBC Amount paid $21.60"),
    )
    mail(
        account,
        inbox,
        "Receipt for your order",
        "x@pay.example",
        at(2026, 10, 4),
        ("o.pdf", PDF, ""),
    )
    response = made(
        browser, recognise=True, consent="once", senders=["pay.example"], words=["receipt"]
    )
    assert response.status_code == 201, response.json()
    drained()
    kept, passed = Item.objects.order_by("message__date")
    assert (kept.state, kept.supplier, kept.amount, kept.currency, kept.date) == (
        Item.State.KEPT,
        "Anthropic, PBC",
        Decimal("21.60"),
        "USD",
        date(2026, 10, 2),
    )
    assert passed.state == Item.State.PASSED and passed.files == []
    assert "Amount paid $21.60" in str(recorded.asked[0]["messages"])
    runs = ActionRun.objects.filter(action="mail.gather")
    assert runs.count() == 2 and {run.consent for run in runs} == {"once"}


def test_a_model_the_owner_cannot_reach_leaves_the_message_waiting(
    browser, account, inbox, monkeypatch
):
    monkeypatch.setattr(installation, "enabled", lambda: True)
    made(browser, recognise=True, consent="once")

    def reached(user_id):
        raise installation.Unavailable("limit_reached")

    monkeypatch.setattr(installation, "allowed", reached)
    mail(account, inbox, "Invoice", "b@anthropic.com", at(2026, 10, 3), ("i.pdf", PDF, ""))
    drained()
    assert Item.objects.get().state == Item.State.WAITING
    assert browser.get("/api/collections").json()["collections"][0]["error"] == "limit_reached"


def test_a_message_waits_for_the_text_of_its_pdf(browser, account, inbox):
    made(browser)
    mail(account, inbox, "Invoice", "b@anthropic.com", at(2026, 10, 3), ("i.pdf", PDF, None))
    drained()
    item = Item.objects.get()
    assert item.state == Item.State.WAITING and item.tried_at is None
    Item.objects.update(created_at=timezone.now() - taking.TEXT_WAIT - timedelta(minutes=1))
    drained()
    assert Item.objects.get().state == Item.State.KEPT


def delivered_at(moment):
    month = delivering.due(moment)
    assert month is not None
    delivering.delivered(month)
    return Month.objects.get(pk=month.pk)


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_on_its_day_the_month_goes_as_a_draft_with_its_files_and_table(
    live, browser, account, inbox
):
    await sync_to_async(_month_on_its_day)(browser, account, inbox)


def _month_on_its_day(browser, account, inbox):
    made(browser)
    collection = Collection.objects.get()
    Collection.objects.update(created_at=at(2026, 10, 1))
    mail(
        account,
        inbox,
        "Your invoice",
        "billing@anthropic.com",
        at(2026, 10, 3),
        ("Invoice-1.pdf", PDF, ""),
    )
    mail(account, inbox, "Invoice", "billing@cloud.example", at(2026, 10, 20), ("R-7.pdf", PDF, ""))
    drained()
    Item.objects.filter(sender="billing@anthropic.com").update(amount="20.00", currency="USD")
    Item.objects.filter(sender="billing@cloud.example").update(amount="5.25", currency="USD")
    assert delivering.due(at(2026, 11, 11, 8)) is None
    month = delivered_at(at(2026, 11, 11, 9))
    assert month.table.parent == month.folder and month.table.title == "Troškovi za Martu 2026-10"
    unsent = month.unsent
    assert unsent.send_at is None and unsent.written["to"] == MARTA
    assert unsent.written["subject"] == "Troškovi za Martu – listopad 2026"
    names = [each["name"] for each in unsent.written["files"]]
    assert names == [
        "2026-10-03 Invoice-1.pdf",
        "2026-10-20 R-7.pdf",
        "Troškovi za Martu 2026-10.xlsx",
    ]
    assert unsent.held.count() == 3
    html = unsent.written["html"]
    assert "<p>Pozdrav Marta,</p>" in html and "25,25" in html and "5,25" in html
    assert "Iznos u EUR" in html and "20,20" in html
    book = load_workbook(
        io.BytesIO(store.path_of(unsent.written["files"][-1]["sha256"]).read_bytes())
    )
    rows = list(book.active.values)
    assert rows[0] == (
        "Dobavljač",
        "Datum",
        "Iznos",
        "Valuta",
        "Iznos u EUR",
        "Datoteke",
        "Predmet",
    )
    assert rows[1][:6] == (
        "Billing",
        datetime(2026, 10, 3),
        20,
        "USD",
        16,
        "2026-10-03 Invoice-1.pdf",
    )
    assert rows[-2][:4] == ("Ukupno", None, 25.25, "USD")
    assert rows[-1][:5] == (None, None, None, "EUR", 20.2)
    assert f"A{len(rows) - 1}:A{len(rows)}" in book.active.merged_cells
    assert delivering.due(at(2026, 11, 12)) is None
    delivering.delivered(month)
    again = Month.objects.get(pk=month.pk)
    assert again.table_id == month.table_id
    rows_again = list(
        load_workbook(
            io.BytesIO(store.path_of(again.unsent.written["files"][-1]["sha256"]).read_bytes())
        ).active.values
    )
    assert rows_again == rows
    assert collection.pk == month.collection_id


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_month_that_sends_itself_leaves_through_the_mail_loop(
    live, browser, account, inbox
):
    await sync_to_async(_month_sending_itself)(browser, account, inbox)


def _month_sending_itself(browser, account, inbox):
    made(browser, sends="send")
    Collection.objects.update(created_at=at(2026, 10, 1))
    mail(account, inbox, "Invoice", "b@anthropic.com", at(2026, 10, 3), ("i.pdf", PDF, ""))
    drained()
    month = delivered_at(at(2026, 11, 11, 10))
    assert month.unsent.send_at is not None and not month.unsent.sending


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_month_past_before_the_collection_goes_only_when_asked(
    live, browser, account, inbox
):
    await sync_to_async(_month_past_asked)(browser, account, inbox)


def _month_past_asked(browser, account, inbox):
    made(browser)
    mail(account, inbox, "Invoice", "b@anthropic.com", at(2026, 9, 3), ("i.pdf", PDF, ""))
    drained()
    month = Month.objects.get()
    assert month.past and delivering.due() is None
    collection = Collection.objects.get()
    response = browser.post(f"/api/collections/{collection.pk}/months/{month.pk}/send")
    assert response.status_code == 200
    assert delivering.deliver_next()
    assert Month.objects.get().delivered_at is not None
    assert Unsent.objects.count() == 1


def _rows(node):
    with xlsx.workbook(node) as book:
        return list(load_workbook(book).active.values)


def _lines(node) -> list[str]:
    doc = history.doc_of(node.tabs.get().room)
    return [block.text for block in blocks.in_order(blocks.read(doc, {})) if block.text][:2]


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_each_month_and_the_summary_keep_a_table_saying_whether_it_was_sent(
    live, browser, account, inbox
):
    await sync_to_async(_tables_kept)(browser, account, inbox)


def _tables_kept(browser, account, inbox):
    made(browser)
    collection = Collection.objects.get()
    Collection.objects.update(created_at=at(2026, 10, 1))
    mail(account, inbox, "Invoice", "b@anthropic.com", at(2026, 10, 3), ("a.pdf", PDF, ""))
    mail(account, inbox, "Invoice", "b@cloud.example", at(2026, 10, 9), ("c.pdf", PDF, ""))
    mail(account, inbox, "Invoice", "b@anthropic.com", at(2026, 11, 2), ("b.pdf", PDF, ""))
    drained()
    Item.objects.filter(sender="b@anthropic.com").update(
        supplier="Anthropic", amount="20.00", currency="USD", converted="16.00"
    )
    Item.objects.filter(sender="b@cloud.example").update(
        supplier="Cloud", amount="5.00", currency="EUR", converted="5.00"
    )
    months.touched(collection.pk)
    while tabling.tabled_next():
        pass
    october, november = Month.objects.order_by("month")
    assert october.table.parent_id == october.folder_id
    assert october.table.title == "Troškovi za Martu 2026-10"
    assert _lines(october.table) == ["Troškovi za Martu – listopad 2026", "Nije poslano"]
    assert [row[:5] for row in _rows(october.table)[1:3]] == [
        ("Anthropic", datetime(2026, 10, 3), 20, "USD", 16),
        ("Cloud", datetime(2026, 10, 9), 5, "EUR", 5),
    ]
    collection.refresh_from_db()
    assert collection.recap.parent_id == collection.folder_id
    assert collection.recap.title == "Troškovi za Martu – Rekapitulacija"
    assert _rows(collection.recap) == [
        ("Dobavljač", "listopad", "studeni", "Ukupno"),
        ("Anthropic", 16, 16, 32),
        ("Cloud", 5, None, 5),
        ("Ukupno", 21, 16, 37),
        ("Poslano", "Ne", "Ne", None),
    ]
    assert _lines(collection.recap)[0] == "Troškovi za Martu – Rekapitulacija 2026"
    rewritten, written = [], tabling._written
    tabling._written = lambda *given: rewritten.append(given) or written(*given)
    try:
        months.touched(collection.pk)
        while tabling.tabled_next():
            pass
    finally:
        tabling._written = written
    assert rewritten == []

    month = delivered_at(at(2026, 11, 11, 9))
    while tabling.tabled_next():
        pass
    month.refresh_from_db()
    assert month.table_id == october.table_id
    drafted = tabling.moment(month.delivered_at, "hr")
    assert _lines(month.table)[1] == f"Skica od {drafted}, nije poslana"
    assert _rows(Collection.objects.get().recap)[-1][1] == "Skica"

    months.left(month.unsent_id)
    while tabling.tabled_next():
        pass
    month.refresh_from_db()
    sent = tabling.moment(month.sent_at, "hr")
    assert _lines(month.table)[1] == f"Poslano {sent}"
    day = month.sent_at.astimezone(months.ZONE)
    assert _rows(Collection.objects.get().recap)[-1][1] == f"{day.day}.{day.month}.{day.year}."


def test_messages_chosen_by_hand_join_a_collection(browser, account, inbox):
    made(browser, senders=[], words=["nikad"])
    collection = Collection.objects.get()
    chosen = mail(
        account, inbox, "Račun", "ured@hep.example", at(2026, 10, 7), ("hep.pdf", PDF, "")
    )
    response = browser.post(
        "/api/mail/actions/mail.gather",
        {"target": {"messages": [chosen.pk]}, "parameters": {"collection": collection.pk}},
        content_type=JSON,
    )
    assert response.json() == {"changed": 1}
    drained()
    item = Item.objects.get()
    assert item.chosen and item.state == Item.State.KEPT and item.supplier == "Ured"
    stranger = User.objects.create_user("ana@example.com", "Kamen-Most-Rijeka-71")
    other = Collection.objects.create(owner=stranger, name="Tuđa", since=date(2026, 1, 1))
    response = browser.post(
        "/api/mail/actions/mail.gather",
        {"target": {"messages": [chosen.pk]}, "parameters": {"collection": other.pk}},
        content_type=JSON,
    )
    assert response.status_code == 404


def test_another_users_collection_is_not_found(browser, account):
    made(browser)
    collection = Collection.objects.get()
    stranger = User.objects.create_user("ana@example.com", "Kamen-Most-Rijeka-71")
    browser.force_login(stranger)
    assert browser.get(f"/api/collections/{collection.pk}").status_code == 404
    assert browser.get("/api/collections").json() == {"collections": []}


def test_a_bill_in_another_currency_carries_its_amount_by_the_rate_of_the_day_before(
    browser, account, inbox, monkeypatch, asked
):
    monkeypatch.setattr(installation, "enabled", lambda: True)
    bill = {"bill": True, "supplier": "Anthropic, PBC", "date": "2026-10-02"}
    monkeypatch.setattr(
        model,
        "answer",
        Recorded(
            message("tool_use", used("u1", "bill", {**bill, "amount": "21.60", "currency": "USD"}))
        ),
    )
    mail(account, inbox, "Receipt", "b@anthropic.com", at(2026, 10, 3), ("r.pdf", PDF, "$21.60"))
    made(browser, recognise=True, consent="once")
    drained()
    kept = Item.objects.get()
    assert (kept.converted, kept.rate, kept.rated) == (
        Decimal("17.28"),
        Decimal("1.25"),
        Item.Rated.REFERENCE,
    )
    assert asked == [("USD", "2026-10-01")]
    collection = Collection.objects.get()
    url = f"/api/collections/{collection.pk}/items/{kept.pk}"
    assert browser.put(url, {"converted": "17,50"}, content_type=JSON).status_code == 400
    answer = browser.put(url, {"converted": "17.50"}, content_type=JSON).json()
    assert (answer["converted"], answer["rated"]) == ("17.50", "hand")
    assert Item.objects.get().rate == Decimal("1.234286")
    answer = browser.put(url, {"converted": None}, content_type=JSON).json()
    assert (answer["converted"], answer["rated"]) == ("17.28", "reference")
    month = Month.objects.get()
    items = browser.get(f"/api/collections/{collection.pk}/months/{month.pk}/items").json()
    assert [
        (each["supplier"], each["amount"], each["converted"], each["files"])
        for each in items["items"]
    ] == [("Anthropic, PBC", "21.60", "17.28", 1)]


def test_a_currency_without_a_rate_holds_the_month_back(browser, account, inbox, monkeypatch):
    made(browser)
    Collection.objects.update(created_at=at(2026, 10, 1))
    mail(account, inbox, "Invoice", "b@anthropic.com", at(2026, 10, 3), ("i.pdf", PDF, ""))
    drained()
    Item.objects.update(amount="900", currency="JPY")
    month = delivering.due(at(2026, 11, 11, 10))
    delivering.delivered(month)
    month = Month.objects.get()
    assert (month.failed, month.delivered_at, month.unsent) == (delivering.UNRATED, None, None)


def filed(folder, owner, title, text):
    blob = store.put(io.BytesIO(PDF + title.encode()))
    read = BlobText.objects.create(blob=blob, page_count=1, extracted_at=timezone.now())
    BlobPage.objects.create(source=read, number=1, text=text)
    return created(folder, Node.Kind.FILE, title, blob, owner, "pdf")


def test_a_file_put_in_a_months_folder_joins_the_bill_of_its_amount(
    browser, account, inbox, monkeypatch, owner
):
    monkeypatch.setattr(installation, "enabled", lambda: True)
    funded = {"bill": True, "supplier": "OpenAI", "amount": "5.48", "currency": "USD"}
    recorded = Recorded(
        message("tool_use", used("u1", "bill", {**funded, "date": "2026-10-18"})),
        message("tool_use", used("u2", "bill", {**funded, "date": "2026-10-19"})),
        message("tool_use", used("u3", "bill", {**funded, "date": "2026-10-18"})),
        message(
            "tool_use",
            used(
                "u4",
                "bill",
                {"bill": True, "supplier": "OpenAI", "amount": "23.00", "currency": "EUR"},
            ),
        ),
    )
    monkeypatch.setattr(model, "answer", recorded)
    mail(account, inbox, "Your account has been funded", "noreply@ai.example", at(2026, 10, 18))
    made(
        browser,
        recognise=True,
        consent="once",
        attached=False,
        senders=["ai.example"],
        words=["funded"],
    )
    drained()
    bill = Item.objects.get()
    assert (bill.files, bill.told) == ([], True)
    folder = months.folder_for(bill.month)
    invoice = filed(folder, owner, "Invoice-0014", "Total $5.48")
    receipt = filed(folder, owner, "Receipt-2217", "Amount paid $5.48")
    taking.forget(bill.collection_id)
    drained()
    assert list(Item.objects.values_list("files", flat=True)) == [
        [str(invoice.pk), str(receipt.pk)]
    ]
    plus = filed(folder, owner, "Invoice-HUE963DL", "Total €23.00")
    taking.forget(bill.collection_id)
    drained()
    own = Item.objects.get(node=plus)
    assert (own.state, own.amount, own.currency, own.files, own.converted) == (
        Item.State.KEPT,
        Decimal("23.00"),
        "EUR",
        [str(plus.pk)],
        Decimal("23.00"),
    )
    assert "Total €23.00" in str(recorded.asked[3]["messages"])
    taking.forget(bill.collection_id)
    drained()
    assert Item.objects.count() == 2


def test_a_bill_without_its_file_holds_the_month_until_its_file_joins_it(
    browser, account, inbox, monkeypatch, owner
):
    monkeypatch.setattr(installation, "enabled", lambda: True)
    funded = {"bill": True, "supplier": "OpenAI", "amount": "15.05", "currency": "USD"}
    monkeypatch.setattr(
        model,
        "answer",
        Recorded(
            message("tool_use", used("u1", "bill", {**funded, "date": "2026-10-15"})),
            message("tool_use", used("u2", "bill", {**funded, "date": "2026-10-15"})),
        ),
    )
    monkeypatch.setattr(converting, "converted", lambda item: True)
    mail(account, inbox, "Your account has been funded", "noreply@ai.example", at(2026, 10, 15))
    made(
        browser,
        recognise=True,
        consent="once",
        attached=False,
        senders=["ai.example"],
        words=["funded"],
    )
    Collection.objects.update(created_at=at(2026, 10, 1))
    drained()
    delivering.delivered(delivering.due(at(2026, 11, 11, 10)))
    month = Month.objects.get()
    assert (month.failed, month.delivered_at, month.unsent) == (UNFILED, None, None)
    filed(months.folder_for(month), owner, "Invoice-0023", "Total $15.05")
    taking.forget(month.collection_id)
    drained()
    month.refresh_from_db()
    assert (month.failed, month.asked_at is not None) == ("", True)
    assert delivering.due() == month


def test_a_bill_without_its_file_is_told_by_the_message_that_brought_it():
    data = {
        "collection": "Troškovi",
        "supplier": "OpenAI",
        "amount": "5.48",
        "currency": "USD",
        "folder": 3,
        "message": 41,
    }
    worded = notices.worded(Notice(kind=Notice.Kind.BILL, data=data), "hr", 0)
    assert (worded["title"], worded["body"], worded["url"]) == (
        "Račun bez datoteke: Troškovi",
        "OpenAI · 5,48 USD",
        "/mail/3/41",
    )
