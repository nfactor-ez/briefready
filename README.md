# BriefReady

BriefReady turns one pasted client request into an editable project brief. It separates what the client stated from vague wording and unanswered decisions, shows exact source phrases, and provides a deliverables checklist and prioritized questions. Results are automatically grouped into filterable categories. Unclear points show possible interpretations; selecting one turns it into a question for the client and does not treat it as confirmed. A ready-to-send client message and plain-text download make the review easy to share.

## Run locally

Requires Node.js 18 or newer. No package install or API key is needed.

```bash
node server.mjs
```

Open `http://127.0.0.1:4173`.

Run the checks with `node tests/analyzer.test.mjs`.

## How it works

`analyzer.mjs` examines the request entirely in the browser. It recognizes common deliverables, features, dates, budget and responsibilities; flags vague or tentative phrases; and checks for common missing decisions. A narrow fallback captures unusual outputs named directly after verbs such as “make” or “build.” A Confirmed or Unclear item is always paired with an exact substring of the pasted request. Missing items have no quote. The brief uses confirmed details and marks other fields **To be confirmed**.

This is a rules-based first version. It can miss unusual wording, languages other than English, or subtle contradictions. Users should review the result with their client before work starts. The request is not uploaded or stored by this application.

## Static hosting

The app can be hosted as static files: `index.html`, `styles.css`, `app.mjs`, `analyzer.mjs`, `hero-video.mp4`, and `bg-building.webp`. The included Node server is for local review. Host the contents of this directory at the site root; no build step is needed.

The interface adapts the monochrome typography, floating pill navigation, and hero media from the user's E-Cell frontend project. The review workflow and BriefReady content are specific to this product.

## Round 2 changes from the plan

The Round 1 plan proposed React, Express and an AI extraction API. This version uses dependency-free browser modules to keep the core workflow available without an API key or server-side processing. The rules-based method is disclosed in the interface and here. A later version can add a model-backed review while preserving exact-quote checks and user oversight.
