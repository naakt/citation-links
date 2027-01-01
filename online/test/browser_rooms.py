import re
from playwright.sync_api import expect


def check_duplicate_move(page, url):
    # Hold the move request in transit. Both clicks
    # reach the real UI before it can render the next station.
    held = []
    requests = []
    def hold_move(route):
        if route.request.post_data_json.get("action") == "move":
            requests.append(route.request.post_data_json)
            if len(requests) == 1:
                held.append(route)
                return
        route.continue_()
    page.route(url+"race", hold_move)
    try:
        choice = page.locator(".choice:not(.is-target)").first
        choice.evaluate("b=>{b.click(); b.click();}")
        expect(page.locator("#race-action-status")).to_have_text("Confirming hop…")
        page.wait_for_function("document.querySelector('#race-action-status')?.textContent.length > 0")
        assert held
        held[0].fulfill(response=held[0].fetch())
        expect(page.locator(".metric-strip")).to_contain_text("1 hop")
        # A subsequent legitimate action must work. Its response is also a
        # synchronization point after the first request queue drains.
        page.get_by_role("button", name="Quit race").click()
        expect(page.locator("#setup")).to_be_visible()
        assert len(requests) == 1
        expect(page.locator("#message")).not_to_contain_text("Refresh")
    finally:
        page.unroute(url+"race", hold_move)


def check_unavailable_invitation(page, url):
    invite = url+"multiplayer.html#join=0000000000000000"
    page.goto(invite)
    page.route("**/online/activity", lambda route: route.fulfill(status=503), times=1)
    page.locator("#accept-invite").click()
    expect(page.locator("#message")).to_contain_text("Could not check your current game")
    expect(page).to_have_url(invite)
    page.locator("#accept-invite").click()
    expect(page.locator("#message")).to_contain_text("room may have started or closed")
    page.locator("#dismiss-invite").click()
    expect(page.locator("#join")).to_be_visible()


def check_full_room_feedback(pw, page, url, invite):
    options = url+"multiplayer.html"
    code = invite.split("#join=")[1]
    origin = url.removesuffix("/online/")
    guests = []
    try:
        # Fill the host's five guest seats in the disposable server without running five extra browsers.
        for _ in range(5):
            client = pw.request.new_context(ignore_https_errors=True, extra_http_headers={"Origin":origin})
            guests.append(client)
            assert client.post(url+"identity",data={}).ok
            assert client.post(url+"race",data={"action":"join","code":code}).ok
        for invited in (True, False):
            page.goto(invite if invited else options)
            if not invited:
                page.locator("#code").fill(code)
            join = page.locator("#accept-invite" if invited else "#join button")
            with page.expect_response(lambda r:r.url==url+"race" and r.request.post_data_json.get("action")=="join") as result:
                join.click()
            assert result.value.status == 429 and result.value.json()["code"] == "room_full"
            expect(page.locator("#message")).to_contain_text("This multiplayer room is full. All 6 seats are taken.")
            back = page.get_by_role("link", name="Back to multiplayer options")
            expect(back).to_have_attribute("href", "./multiplayer.html")
            back.click()
            expect(page).to_have_url(options)
            expect(page.locator("#enqueue")).to_be_focused()
            expect(page.locator("#message")).to_be_empty()
        page.goto(invite)
        page.locator("#accept-invite").click()
        expect(page.locator("#room-full-notice")).to_be_visible()
        other_code = "1111111111111111" if code != "1111111111111111" else "2222222222222222"
        page.goto(options+"#join="+other_code)
        expect(page.locator("#invite-detail")).to_contain_text(other_code)
        expect(page.locator("#message")).to_be_empty()
        page.locator("#dismiss-invite").click()
        page.locator("#code").fill(code)
        page.locator("#join button").click()
        expect(page.locator("#room-full-notice")).to_be_visible()
        page.locator("#code").fill(other_code)
        expect(page.locator("#message")).to_be_empty()
    finally:
        for client in guests:
            client.post(url+"race",data={"action":"leave","code":code})
            client.dispose()
    # Ordinary traffic throttling also returns 429 and has a different recovery path.
    page.locator("#code").fill(code)
    page.route("**/online/race",lambda route:route.fulfill(status=429,json={"error":429}),times=1)
    page.locator("#join button").click()
    expect(page.locator("#message")).to_contain_text("Please wait a minute")
    expect(page.get_by_role("link",name="Back to multiplayer options")).to_have_count(0)


def check_busy_invitation(page, url, invite):
    expect(page.locator("#accept-invite")).to_be_enabled()
    solo = page.context.new_page()
    solo.on("dialog", lambda dialog: dialog.accept())
    solo.goto(url+"solo.html")
    solo.locator("#start").click()
    expect(solo.get_by_role("timer")).to_be_visible()

    activity_reads = []
    page.on("request", lambda req: activity_reads.append(req.url) if req.url == url+"activity" else None)
    page.locator("#accept-invite").click()
    expect(page.locator("#message")).to_contain_text("Finish or leave your current activity")
    expect(page).to_have_url(invite)
    assert len(activity_reads) == 1
    solo.get_by_role("button", name="Quit race").click()
    expect(solo.locator("#setup")).to_be_visible()
    solo.close()
    page.locator("#accept-invite").click()
    expect(page.locator("#players li")).to_have_count(2)
    assert len(activity_reads) == 1


def check_shared_challenge_recovery(page, url, shared, challenge):
    page.goto(url+"custom.html#challenge=truncated")
    # Wait until choices arrive so the initial disabled HTML cannot pass the test.
    expect(page.locator("#challenge option").nth(1)).to_be_attached()
    expect(page.locator("#challenge")).to_have_value("")
    expect(page.locator("#challenge-info")).to_contain_text("Choose a challenge")
    expect(page.locator("#custom-start")).to_be_disabled()
    expect(page.locator("#share-challenge")).to_be_disabled()
    page.locator("#challenge").select_option(challenge)
    expect(page.locator("#custom-start")).to_be_enabled()
    expect(page.locator("#share-challenge")).to_be_enabled()
    page.locator("#modifier").select_option("blind")
    expect(page.locator("#custom-start")).to_be_enabled()
    # Open a valid Standard link in the same tab, then follow one for a retired edition.
    page.goto(shared)
    expect(page.locator("#challenge")).to_have_value(challenge)
    expect(page.locator("#modifier")).to_have_value("standard")
    expect(page.locator("#duration")).to_have_value("180")
    expect(page.locator("#citation-view")).to_have_value("metro")
    retired = re.sub(r"dataset=[^&]+", "dataset=arxiv-"+24*"0", shared)
    page.goto(retired)
    expect(page.locator("#challenge-info")).to_contain_text("unavailable")
    expect(page.locator("#challenge")).to_have_value("")
    expect(page.locator("#custom-start")).to_be_disabled()
    expect(page.locator("#share-challenge")).to_be_disabled()
    page.locator("#shuffle").click()
    expect(page.locator("#custom-start")).to_be_enabled()
    expect(page.get_by_role("timer")).to_have_count(0)
