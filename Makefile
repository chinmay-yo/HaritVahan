# HaritVahan developer commands. Python 3.12+ and Node 22 are required.
PY ?= python3
WEB := apps/web

.PHONY: install web web-test test e2e perf check run data golden contracts docker docker-run clean

install:            ## install Python and web dependencies
	$(PY) -m pip install -r requirements-dev.txt
	cd $(WEB) && npm ci

web:                ## type-check and build the workbench into apps/web/dist
	cd $(WEB) && npm run typecheck && npm run build

web-test:           ## frontend unit tests (node:test + tsx)
	cd $(WEB) && npm test

test:               ## unit, contract, integration, regression, security and performance tests
	HV_NO_AUTOAPP=1 $(PY) -m pytest -q tests

e2e: web            ## Playwright journeys A–E against a real server
	HV_E2E=1 $(PY) -m pytest -q tests/e2e

check: web-test test e2e   ## everything the CI runs

run: web            ## start the workbench on http://localhost:8000
	$(PY) -m uvicorn services.api.app:app --host 0.0.0.0 --port 8000

data:               ## rebuild reference data from the source register (values come only from sources.json)
	$(PY) scripts/build_reference_data.py

golden:             ## regenerate golden regression fixtures (review the diff before committing)
	$(PY) scripts/make_golden.py

contracts:          ## regenerate JSON Schemas and examples in packages/contracts
	$(PY) scripts/gen_contracts.py

docker:             ## build the container image
	docker build -t haritvahan:local .

docker-run:         ## run the container with a persistent volume
	docker run --rm -p 8000:8000 -v haritvahan-data:/data haritvahan:local

clean:
	rm -rf $(WEB)/dist var .pytest_cache
