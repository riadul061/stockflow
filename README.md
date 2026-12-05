# StockFlow – Smart Inventory & Order Management System

An internal admin tool for a fictional e-commerce business, built with HTML5, CSS3 and vanilla JavaScript (ES6 modules). Data is stored in LocalStorage. There are no frameworks, libraries or build step.

- **Repository:** https://github.com/riadul061/stockflow
- **Live demo:** https://stockflow-beta-cyan.vercel.app/
- **Author:** Riadul Islam

## Setup

**Requirements:** a modern browser, Git, and Python 3 (or any static file server). Node.js 20+ is needed only for tests.

ES modules do not load from `file://`, so the folder must be served over HTTP.

```bash
git clone https://github.com/riadul061/stockflow.git
cd stockflow
python -m http.server 8080      # Windows. On macOS/Linux use: python3 -m http.server 8080
```

Open <http://localhost:8080>. With VS Code you can instead use the **Live Server** extension.

Fictional demo data is loaded on the first run. **Demo data** resets it and **Clear data** empties the system.

## How to use

1. **Products:** add a product with a name, SKU, category, price, opening stock and low-stock threshold.
2. **Inventory:** increase or decrease stock with a reason, or change a threshold.
3. **Orders:** create an order, then move it to Processing or Completed, or cancel it.
4. **Dashboard:** review totals, top sellers and stock alerts, and export CSV reports.
5. **Activity:** see what changed and when.

**CSV import** (Products → Import CSV) needs these columns:

```csv
name,sku,category,price,stock,threshold
Sample Product,SMP-001,Accessories,19.99,25,5
```

## Tests

```bash
npm test                              # business-rule unit tests (Node 20+, no install needed)

# optional browser test (needs Python and Playwright)
pip install playwright && playwright install chromium
npm start                             # in another terminal
python3 tests/e2e/browser_test.py     # add --screenshots to regenerate screenshots
```

The browser test uses its own temporary browser profile, so it does not touch your data.

## Features

| Module | What it does |
|---|---|
| Dashboard | Total products, orders, revenue, low and out-of-stock counts, recent orders, top sellers |
| Products | Add, edit, delete, search, category filter, price and stock sorting, validation |
| Inventory | Increase and decrease stock with a reason, thresholds, status filters, adjustment history |
| Orders | Multi-item orders, details, search, status and date filters, status updates, cancellation |
| Activity log | Timestamped record of important actions, with search and type filter |
| UI | Desktop, tablet and mobile layouts, loading and empty states, messages, confirmations |
| Bonus | Smart low-stock alerts, CSV export, CSV import with preview, dark mode |

## Business rules and where they are enforced

| Rule | Implementation |
|---|---|
| Stock never negative | `applyStockChange()` in `js/core/inventory.js`, the only function that changes existing stock |
| Orders reduce stock | `createOrder()` in `js/core/orders.js` |
| No order without enough stock | Repeated lines are merged first; `commit()` saves everything or nothing |
| Cancelling restores stock once | `cancelOrder()` checks the status transition and a `stockRestored` flag |
| Completed cannot return to Pending | `TRANSITIONS` table in `js/core/orders.js` |

## Design decisions

- **Completed and Cancelled are final.** The brief only forbids Completed → Pending; making Completed fully final is a stricter choice.
- **Revenue counts Completed orders only.** The value of open orders is shown separately.
- **Top sellers** are ranked by units in all orders that are not cancelled.
- **Low stock** means `0 < stock <= threshold`; **out of stock** means `stock = 0`.
- **Stock is read-only in the product edit form**, so every change appears in the history.
- **Products in open orders cannot be deleted**, because cancellation must have somewhere to return stock.
- **Money is stored as integer cents** to avoid floating-point errors.
- **Orders keep a copy of product name and price**, so later edits do not rewrite past orders.
- **Smart alerts** list products at or below threshold, or with 7 days or less of stock at the last 30 days' sales rate. Suggested restock = `units sold in 30 days + threshold + 1 − stock`.

## Structure

```
index.html
css/styles.css
js/app.js                routing, theme, startup
js/core/                 business logic (no DOM access, unit tested)
  store.js               LocalStorage and atomic commit()
  products.js inventory.js orders.js activity.js analytics.js csv.js
  seed.js utils.js
js/ui/                   dom.js (safe HTML templates), components.js, views/
tests/                   unit tests and e2e/ browser test
screenshots/
```

Data flow: user action → view → core function → `store.commit()` → LocalStorage → subscribers re-render the current view.

## Deployment (Vercel)

The app is static, so it needs no build step.

1. In Vercel, choose **Add New → Project** and import the GitHub repository.
2. Set **Framework Preset** to **Other** and leave the build command empty.
3. Click **Deploy**.

Live site: <https://stockflow-beta-cyan.vercel.app/>

## Limitations

- Data lives in one browser. There is no server, login or multi-user support.
- Two tabs stay in sync, but LocalStorage has no real transaction locking.
- The activity log keeps the latest 2,000 entries. Stock history is not capped, and LocalStorage is limited to a few MB.
- The brief loading screen is cosmetic, since LocalStorage reads are instant.

## Screenshots

| Dashboard | Products |
|---|---|
| ![Dashboard](screenshots/01-dashboard.png) | ![Products](screenshots/02-products.png) |
| ![Inventory](screenshots/03-inventory.png) | ![Orders](screenshots/04-orders.png) |
| ![Activity log](screenshots/05-activity.png) | ![Create order](screenshots/06-create-order.png) |
| ![Dark mode](screenshots/07-dashboard-dark.png) | ![Tablet](screenshots/08-tablet-dashboard.png) |
| ![Mobile dashboard](screenshots/09-mobile-dashboard.png) | ![Mobile orders](screenshots/10-mobile-orders.png) |

## AI usage

See [AI_USAGE.md](AI_USAGE.md).
