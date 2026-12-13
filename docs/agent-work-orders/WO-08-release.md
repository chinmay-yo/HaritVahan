# Work Order: Container, CI, deployment and release

## Goal
One command builds a runnable image; a tag publishes it to GHCR and the GitHub Release.

## Context
User deliverables; agents.md §10.

## Owned module
`Dockerfile`, `.github/workflows/`, `vercel.json`, `api/`, `netlify.toml`, `Makefile`.

## Inputs and contracts
Python 3.13, Node 22; pinned `requirements.txt` and `apps/web/package-lock.json`.

## Required behaviour
1. Multi-stage image, non-root, healthcheck, persistent `/data` volume.
2. CI runs Python, web, e2e and container smoke tests.
3. Release workflow pushes `ghcr.io/<owner>/haritvahan:<version>` and attaches a `docker save` archive (Docker or Podman) and source zip with checksums.
4. Vercel and Netlify configs with read-only demo option.

## Non-goals
Application behaviour.

## Acceptance criteria
- Container smoke test returns the seeded baseline total 90.1109.
- Release assets attached to the tag.

## Commands to run
```bash
docker build -t haritvahan:local . && docker run --rm -p 8000:8000 haritvahan:local
```

## Handover
Done in repository; publishing requires push access to the GitHub repository.
