AI Usage

Assistant used: Claude (Anthropic). Claude generated the application code, tests, screenshots and documentation from the assessment brief. I ran the project locally, pushed it to GitHub and deployed it to Vercel with its guidance.

1. Prompts used

Prompts are quoted as I typed them (English and Banglish).

#	Prompt	Result
1	The full assessment brief, followed by "complete the project with this instruction"	Complete application, unit and browser tests, README and screenshots
2	"project run korbo kiabaa and github aa push ar jonno commitgula dao" (How do I run the project, and give me the commits for GitHub)	Local server steps, commit list and push commands
3	"git commitgula aksathaa push korboo kivabaa" (How do I push the commits together?)	Explanation that git push sends all commits, with fixes for common errors
4	"sob commitgula aksathaa push korta chai" (I want to push all commits at once)	A single copy-and-paste command block
5	"tumi abar redme.md fiel abar thik kora baniaa daoo" (Rewrite the README properly)	README with project links, setup, usage and Vercel deployment
6	"AI_USAGE.md link tumi thik koraa dao" (Fix AI_USAGE.md)	This document
2. Examples of AI-generated code used

All-or-nothing saving (js/core/store.js):

js
commit(mutator) {
  const draft = structuredClone(read() ?? state);
  const result = mutator(draft);   // may throw
  write(draft);                    // reached only on success
  state = draft;
  notify();
  return result;
}

Restoring stock only once (js/core/orders.js):

js
assertTransition(order, 'Cancelled');
if (order.stockRestored) throw new AppError(`Stock for ${order.number} was already restored.`);

Escaping user text by default (js/ui/dom.js):

js
export function html(strings, ...values) {
  return new SafeHtml(strings.reduce((out, part, i) => out + render(values[i - 1]) + part));
}
3. Modifications to AI-generated code

These corrections were made by the AI while testing and reviewing its first version:

Change	Reason
Stock decrease closes the dialog before showing the success message	The message disappeared with the dialog
Category matching ignores the product being edited	"gadgets" could not be corrected to "Gadgets"
Sidebar background runs the full page height	It stopped part way on long pages
CSV file-size error uses AppError	Replaced a fragile comparison of error text

My own steps were setting the Git author, adding the repository, updating the README and deploying to Vercel.

4. How the generated code was tested
26 unit tests (npm test, run by the AI) covering validation, stock limits, every order rule, persistence, corrupt data, analytics and CSV.
Browser test in headless Chromium (tests/e2e/browser_test.py, run by the AI): main flows, confirmations, HTML in a product name, CSV import and export, reload persistence, empty states, and no horizontal page scroll at 320, 390, 768, 1024 and 1366 px. No console errors.
Visual review of screenshots by the AI.
Local run: I served the project on my Windows computer with python -m http.server 8080.
5. Incorrect AI suggestions and how they were handled

A. Wrong test expectation. An AI-written test ordered 2, 3 (then cancelled) and 4 units from a stock of 10 with threshold 3, and expected a low-stock alert. Four units remain, which is above the threshold, so the test failed. The application was right and the test was wrong. The last order was changed to 5 units, leaving exactly 3, and the expected totals were updated.

B. Success message that vanished. The generated decrease-stock code showed the message while the dialog was still open, so it was removed along with the dialog. The first browser run passed because it checked immediately. A code review found it, a script confirmed the message was gone after 500 ms, and the order of the two calls was swapped. The browser test now waits before checking.

js
// before
if (ok && attempt(() => adjustStock(...), 'Stock updated.')) dialog.close();
// after
if (ok && attempt(() => adjustStock(...))) { dialog.close(); toast('Stock updated.'); }

C. Category capitalisation. The code that reuses an existing category spelling also matched the product being edited, silently undoing a capitalisation fix. It now excludes that product, and a unit test covers it.
