"""End-to-end test in a real browser.
Usage: npm start (in one terminal), then: python3 tests/e2e/browser_test.py
Add --screenshots to refresh the images in screenshots/.
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

URL = "http://localhost:8080/"
SHOTS = Path(__file__).resolve().parents[2] / "screenshots"
errors = []


def watch(page):
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))


def data(page):
    return page.evaluate("JSON.parse(localStorage.getItem('stockflow:data'))")


def product(page, sku):
    return next(p for p in data(page)["products"] if p["sku"] == sku)


def go(page, name):
    page.goto(URL + "#" + name)
    expect(page.locator("#page-title")).not_to_be_empty()
    page.wait_for_selector("nav a[aria-current]")


def toast(page, text):
    expect(page.locator(".toast", has_text=text).first).to_be_visible()


def step(name):
    print("PASS", name)


with sync_playwright() as p:
    browser = p.chromium.launch()
    context = browser.new_context(viewport={"width": 1366, "height": 900}, accept_downloads=True)
    page = context.new_page()
    watch(page)
    page.goto(URL)
    expect(page.locator(".stat")).to_have_count(4)
    expect(page.locator(".stat").first).to_contain_text("11")
    step("dashboard renders with demo data")

    # Products: validation, add, edit, search, filter, sort, delete
    go(page, "products")
    page.click("[data-action=add]")
    page.click("dialog button[type=submit]")
    expect(page.locator("[data-error=name]")).to_be_visible()
    step("product validation errors shown inline")
    for name, value in [("name", "<img src=x onerror=alert(1)>"), ("sku", "tst-001"), ("category", "Testing"),
                        ("price", "12.50"), ("stock", "5"), ("threshold", "2")]:
        page.fill(f"dialog [name={name}]", value)
    page.click("dialog button[type=submit]")
    toast(page, "Product added")
    expect(page.locator("#results img")).to_have_count(0)
    step("product added; HTML in a name is shown as text")
    page.fill("[name=search]", "TST-001")
    expect(page.locator("#results tbody tr")).to_have_count(1)
    assert page.evaluate("document.activeElement.name") == "search"
    page.click("[data-action=edit]")
    page.fill("dialog [name=name]", "Test Gadget")
    expect(page.locator("dialog [name=stockView]")).to_be_disabled()
    page.click("dialog button[type=submit]")
    toast(page, "Product saved")
    step("search keeps focus; edit saves")
    page.fill("[name=search]", "")
    page.select_option("[name=category]", "Audio")
    expect(page.locator("#results tbody tr")).to_have_count(2)
    page.select_option("[name=category]", "")
    page.select_option("[name=sort]", "price-desc")
    expect(page.locator("#results tbody tr").first).to_contain_text("Monitor")
    page.select_option("[name=sort]", "stock-asc")
    expect(page.locator("#results tbody tr").first).to_contain_text("Power Bank")
    step("category filter and price/stock sorting")

    # Inventory
    go(page, "inventory")
    page.fill("[name=search]", "TST-001")
    page.click("[data-action=increase]")
    page.fill("dialog [name=quantity]", "5")
    page.fill("dialog [name=reason]", "Delivery")
    page.click("dialog button[type=submit]")
    toast(page, "Stock updated")
    assert product(page, "TST-001")["stock"] == 10
    page.click("[data-action=decrease]")
    page.fill("dialog [name=quantity]", "11")
    page.fill("dialog [name=reason]", "Recount")
    page.click("dialog button[type=submit]")
    expect(page.locator("dialog [data-error=quantity]")).to_contain_text("cannot go below 0")
    assert product(page, "TST-001")["stock"] == 10
    page.fill("dialog [name=quantity]", "2")
    page.click("dialog button[type=submit]")
    page.click("[data-confirm]")
    toast(page, "Stock updated")
    expect(page.locator("dialog")).to_have_count(0)
    page.wait_for_timeout(500)  # regression: the message used to vanish with the dialog
    expect(page.locator(".toast", has_text="Stock updated").last).to_be_visible()
    assert product(page, "TST-001")["stock"] == 8
    page.click("[data-action=threshold]")
    page.fill("dialog [name=threshold]", "9")
    page.click("dialog button[type=submit]")
    expect(page.locator("#levels .badge-low")).to_be_visible()
    step("increase, guarded decrease, threshold and low-stock badge")

    # Orders
    go(page, "orders")
    tid = product(page, "TST-001")["id"]
    page.click("[data-action=create]")
    page.fill("dialog [name=customerName]", "Demo Customer Test")
    page.fill("dialog [name=customerEmail]", "test@example.com")
    page.select_option("dialog [data-product]", tid)
    page.fill("dialog [data-quantity]", "9")
    page.click("dialog button[type=submit]")
    expect(page.locator("dialog .form-error")).to_contain_text("Insufficient stock")
    assert product(page, "TST-001")["stock"] == 8
    step("order rejected when stock is insufficient")
    page.fill("dialog [data-quantity]", "3")
    expect(page.locator("#total")).to_have_text("$37.50")
    page.click("dialog button[type=submit]")
    toast(page, "created")
    assert product(page, "TST-001")["stock"] == 5
    number = data(page)["orders"][0]["number"]
    step("order created and stock reduced")

    go(page, "products")
    page.fill("[name=search]", "TST-001")
    page.click("[data-action=delete]")
    page.click("[data-confirm]")
    toast(page, "open order")
    step("product in an open order cannot be deleted")

    go(page, "orders")
    page.fill("[name=search]", number)
    page.click("[data-action=cancel]")
    page.click("dialog [data-close]:has-text('Keep')")
    assert product(page, "TST-001")["stock"] == 5
    page.click("[data-action=cancel]")
    page.click("[data-confirm]")
    toast(page, "Stock restored")
    assert product(page, "TST-001")["stock"] == 8
    expect(page.locator("[data-action=cancel]")).to_have_count(0)
    step("cancel asks first, restores stock once, button disappears")

    page.fill("[name=search]", "")
    page.select_option("[name=status]", "Pending")
    first = page.locator("[data-order]").first
    oid = first.get_attribute("data-order")
    page.select_option(f"[data-order='{oid}']", "Completed")
    page.click("dialog [data-close]:has-text('Keep')")
    expect(page.locator(f"[data-order='{oid}']")).to_have_value("")
    page.select_option(f"[data-order='{oid}']", "Completed")
    page.click("[data-confirm]")
    toast(page, "is now Completed")
    page.select_option("[name=status]", "Completed")
    expect(page.locator(f"[data-order='{oid}']")).to_have_count(0)
    page.locator("[data-action=view]").first.click()
    expect(page.locator("dialog")).to_contain_text("This order is final")
    page.keyboard.press("Escape")
    step("status update; completed order is final")

    # Status change from the details dialog (confirmation stacked on top)
    page.select_option("[name=status]", "Pending")
    page.locator("[data-action=view]").first.click()
    page.click("dialog [data-status=Processing]")
    expect(page.locator("#details .badge-processing")).to_be_visible()
    page.keyboard.press("Escape")
    step("status update from order details")

    go(page, "activity")
    for text in ["created", "cancelled", "moved from", "stock increased", "threshold changed"]:
        expect(page.locator(".timeline li", has_text=text).first).to_be_visible()
    expect(page.locator(".timeline time").first).to_have_attribute("datetime", __import__("re").compile("T"))
    step("activity log records actions with timestamps")

    # Dashboard matches the data
    go(page, "dashboard")
    state = data(page)
    revenue = sum(o["totalCents"] for o in state["orders"] if o["status"] == "Completed") / 100
    expect(page.locator(".stat").nth(2)).to_contain_text(f"${revenue:,.2f}")
    expect(page.locator(".stat").nth(1)).to_contain_text(str(len(state["orders"])))
    with page.expect_download() as download:
        page.click("[data-id=orders]")
    assert number in Path(download.value.path()).read_text(encoding="utf-8-sig")
    page.locator("[data-action=restock]").first.click()
    expect(page.locator("dialog [name=reason]")).to_have_value("Restock")
    page.keyboard.press("Escape")
    step("dashboard totals, CSV export and restock shortcut")

    # CSV import
    go(page, "products")
    page.click("[data-action=import]")
    page.set_input_files("dialog input[type=file]", files=[{"name": "p.csv", "mimeType": "text/csv", "buffer":
        b"name,sku,category,price,stock,threshold\nImported Item,IMP-1,Testing,3.50,4,1\nBad,,Testing,x,1,1\n"}])
    expect(page.locator("#preview")).to_contain_text("1 row(s) ready")
    page.click("[data-import]")
    toast(page, "Imported 1")
    assert product(page, "IMP-1")["stock"] == 4
    step("CSV import with preview")

    # Persistence, theme, empty states
    page.reload()
    expect(page.locator("#results")).to_contain_text("Imported Item")
    page.click("#theme-toggle")
    page.reload()
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    step("data and dark mode persist across reload")
    page.click("#clear-data")
    page.click("[data-confirm]")
    expect(page.locator("#results")).to_contain_text("No products yet")
    for name, text in [("dashboard", "No orders yet"), ("orders", "No orders yet"), ("activity", "No activity")]:
        go(page, name)
        expect(page.locator("#view")).to_contain_text(text)
    go(page, "orders")
    page.click("[data-action=create]")
    toast(page, "No product has stock")
    step("clear data and empty states")

    # Responsive: no horizontal page scroll at any size
    page.click("#reset-data")
    page.click("[data-confirm]")
    for width, height in [(1366, 900), (1024, 768), (768, 1024), (390, 844), (320, 640)]:
        page.set_viewport_size({"width": width, "height": height})
        for name in ["dashboard", "products", "inventory", "orders", "activity"]:
            go(page, name)
            overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert overflow <= 0, f"{name} overflows by {overflow}px at {width}"
        go(page, "orders")
        page.click("[data-action=create]")
        box = page.locator("dialog").bounding_box()
        assert box["width"] <= width
        page.keyboard.press("Escape")
    step("no horizontal overflow from 320px to 1366px")

    if "--screenshots" in sys.argv:
        SHOTS.mkdir(exist_ok=True)

        def shoot(file, name, size, theme="light", action=None, full=True):
            ctx = browser.new_context(viewport={"width": size[0], "height": size[1]},
                                      device_scale_factor=2 if size[0] < 500 else 1)
            pg = ctx.new_page()
            watch(pg)
            pg.add_init_script(f"localStorage.setItem('stockflow:theme','{theme}')")
            go(pg, name)
            if action:
                action(pg)
            pg.screenshot(path=str(SHOTS / file), full_page=full)
            ctx.close()

        desktop = (1366, 850)
        for i, name in enumerate(["dashboard", "products", "inventory", "orders", "activity"], 1):
            shoot(f"0{i}-{name}.png", name, desktop)

        def order_form(pg):
            pg.click("[data-action=create]")

        shoot("06-create-order.png", "orders", desktop, action=order_form, full=False)
        shoot("07-dashboard-dark.png", "dashboard", desktop, "dark")
        shoot("08-tablet-dashboard.png", "dashboard", (768, 1024), full=False)
        shoot("09-mobile-dashboard.png", "dashboard", (390, 844), full=False)
        shoot("10-mobile-orders.png", "orders", (390, 844), full=False)
        step("screenshots saved")

    browser.close()

assert not errors, errors
print("ALL BROWSER CHECKS PASSED, no console errors")
