# BriefReady

BriefReady turns a client’s project message into an editable, evidence-backed brief. It keeps confirmed statements separate from vague wording and missing decisions, then helps the builder handle the client’s answers and later scope changes.

## Run it locally

Requires Node.js 18 or newer. The core product needs no package install, account, API key, or database.

```bash
git clone https://github.com/nfactor-ez/briefready.git
cd briefready
node server.mjs
```

Open `http://127.0.0.1:4173`. To use another port, set `PORT` in your shell before starting the server. The site can also be served as static files on GitHub Pages. `server.mjs` is only a local static-file server.

## Main journey

The result opens as four guided steps: **Review → Edit brief → Client answers → Scope changes**. Only the current step is shown, and the user can move back without losing edits.

1. Click **Try a real example** for an instant review, or paste one project request (or choose from eight sample requests across web, video, design, writing, and presentations) and click **Review request**.
2. Read the original text beside Confirmed, Unclear, and Missing findings. Confirmed and Unclear findings have exact source quotes.
3. Open **Client not replying?** to copy a short preparation plan based on confirmed details. Unresolved work stays on hold.
4. Optionally click **Run AI check**. A quantized MiniLM language model runs in the browser to find additional semantically related details. Its suggestions still quote exact text; tentative wording stays open. The first use downloads about 23 MB of model weights and needs internet access.
5. Edit the draft brief, deliverables checklist, questions, and client message. Copy or download the result.
6. Paste the client’s reply, match numbered answers to questions, and approve only answers supported by that reply. The revised brief keeps unresolved decisions open.
7. Review the **Agreed requirements** list, edit it to match the approved scope, then paste a later client message in **Spot a change in scope**. The comparison highlights added, changed, and explicitly removed requirements. An omitted detail is not treated as removed.

The draft is saved in this browser so a refresh does not erase edits. **Clear draft** removes the local copy.

## Appearance and motion

The default interface uses a light portfolio-inspired layout with blue accents, an animated example review, section reveals, and a scroll progress indicator. Use **Original look** in the header to restore the earlier dark green interface at any time. The choice is saved in this browser. Motion is reduced automatically when the device requests reduced motion.

## Architecture

| Part | Job |
| --- | --- |
| `analyzer.mjs` | Dependency-free phrase review of explicit deliverables, features, constraints, dates, responsibilities, vague wording, and common gaps. |
| `review-builder.mjs` | Generates the brief, checklist, and prioritized questions from confirmed and unresolved findings. |
| `semantic-review.mjs` | Compares request sentences with semantic examples and validates every model-suggested quote against the source. |
| `browser-model.mjs` | Loads `@huggingface/transformers@4.3.2` and the quantized [`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2) model on demand. It uses browser WASM; no inference API is called. |
| `answer-loop.mjs` | Maps numbered client replies to questions, checks accepted answers against the pasted reply, and rebuilds the brief. |
| `scope-diff.mjs` | Compares confirmed points with a later message. It requires explicit wording for removals and keeps tentative changes unresolved. |
| `app.mjs` | Renders the UI, manages edits and local drafts, and uses browser APIs for copy and text download. |
| `waiting-plan.mjs` | Suggests safe preparation from confirmed findings and lists unresolved work to hold for client approval. |
| `theme.mjs`, `portfolio-theme.css`, `motion.mjs` | Handle the reversible visual theme, responsive styling, and motion effects. |

The frontend uses HTML, CSS, and native JavaScript modules. No build step is required. Requests and replies are processed on the device; model files and JavaScript are downloaded from their public hosts when the optional AI check runs. The app saves the current draft in `localStorage` on that device. It does not send client text to a model server, sync drafts, or send emails.

## Test

```bash
node tests/run.mjs
```

The tests cover exact citations, tentative and excluded features, invalid input, client-answer mapping, unresolved decisions, repeat application, explicit scope removal, silence in a later message, and model-result handling. The UI should also be checked in a browser at desktop and mobile widths because the model and clipboard rely on browser APIs.

## Known limits

- English requests work best. The rules and small on-device model can miss unusual phrasing or subtle context.
- Semantic similarity is a suggestion mechanism, not a final decision. The user should verify every suggested point and confirm the scope with the client.
- Scope comparison catches explicit changes in recognized details; it may miss implied or indirect changes.
- The first AI run needs an internet connection to download model assets. If loading fails, the rules-based review remains usable.
- Drafts are stored only in the current browser profile. They are not synchronized across devices.

## Roadmap

Future work could add richer conflict checks, PDF export, and optional team sharing with consent and access controls. These are not part of the current product.
