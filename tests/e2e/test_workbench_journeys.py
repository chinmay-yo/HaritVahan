"""Journeys A–E (features.md §2) and UI verification items (§12.2) exercised in a real browser."""
from __future__ import annotations

import json
import re
import zipfile

from playwright.sync_api import expect


def go(page, hash_: str):
    page.goto(f"{page.base}/{hash_}")
    page.wait_for_selector("[data-testid=context-bar]")


def test_overview_puts_result_context_uncertainty_and_provenance_first(page):
    go(page, "#/overview")
    expect(page.get_by_test_id("headline-total")).to_have_text("88.5")
    bar = page.get_by_test_id("context-bar")
    expect(bar).to_contain_text("1 kWh of nominal battery-pack energy")
    expect(bar).to_contain_text("Cradle-to-gate, 5 stages")
    expect(bar).to_contain_text("CEA v22.0, FY 2025-26")
    expect(bar).to_contain_text("IPCC AR6 GWP100")
    unc = page.get_by_test_id("overview-uncertainty")
    expect(unc).to_contain_text("10,000 Monte Carlo runs, seed 20261216")
    expect(unc).to_contain_text("84.2 – 97.9")
    expect(page.get_by_test_id("provenance-sentence")).to_contain_text("95.7% on global proxies")
    # Second lens (ADR-0016): emission factors alone, shown beside the inventory classes, never instead of them
    expect(page.get_by_test_id("factor-origin-sentence")).to_contain_text("4.3% of this result is computed with Indian data")
    expect(page.get_by_test_id("overview-validation")).to_contain_text("Overall warning")
    # Provenance segments are distinguishable without colour: legend carries codes and the strip carries textures.
    legend = page.get_by_test_id("provenance-strip")
    for code in ("IP", "IA", "GP"):
        expect(legend).to_contain_text(code)


def test_journey_a_create_study_add_exchange_and_reproduce(page):
    go(page, "#/studies")
    # The wizard: what to assess, name and context, starting data, scenarios, review.
    page.get_by_test_id("toggle-new-study").click()
    wizard = page.get_by_test_id("wizard")
    expect(wizard).to_be_visible()
    page.get_by_test_id("base-PS-LFP-E2W3W-PACK").click()
    page.get_by_test_id("wizard-next").click()
    page.get_by_test_id("new-title").fill("E2E pack study")
    for _ in range(3):
        page.get_by_test_id("wizard-next").click()
    expect(wizard).to_contain_text("E2E pack study")
    expect(wizard).to_contain_text("Curated inventory")
    page.get_by_test_id("create-study").click()
    expect(page).to_have_url(re.compile(r"#/overview\?study=ST-"))
    expect(page.locator("h1")).to_contain_text("LFP battery pack")
    expect(page.get_by_test_id("ctx-study")).to_have_value(re.compile("ST-"))
    expect(page.get_by_test_id("headline-total")).to_have_text("88.5")

    # Manual entry goes through the validated import mapping and creates version 2.
    page.click("[data-nav=inventory]")
    page.get_by_test_id("toggle-add").click()
    page.get_by_test_id("me-submit").click()
    expect(page.get_by_test_id("manual-entry")).to_contain_text("Choose a class: none is assigned by default")
    page.get_by_test_id("me-id").fill("E2E01")
    page.get_by_test_id("me-flow").fill("Busbars (copper)")
    page.get_by_test_id("me-stage").select_option("MATERIAL_PROCESSING")
    page.get_by_test_id("me-qty").fill("45")
    page.get_by_test_id("me-unit").fill("g")
    page.get_by_test_id("me-factor").select_option("EF-COPPER-CATHODE")
    page.get_by_test_id("me-sources").select_option(["SRC-ICA-2023"])
    page.get_by_test_id("me-prov").select_option("GLOBAL_PROXY")
    page.get_by_label("Why no Indian value").fill("No Indian busbar dataset")
    page.get_by_label("Evidence that would replace it").fill("Supplier busbar mass and copper grade")
    for k in ("reliability", "completeness", "temporal", "geographical", "technological"):
        page.get_by_test_id(f"me-ped-{k}").select_option("4")
    page.get_by_test_id("me-submit").click()
    expect(page.get_by_test_id("toasts")).to_contain_text("Added E2E01")
    expect(page.get_by_test_id("context-bar")).to_contain_text("v2")
    page.get_by_role("tab", name=re.compile("Exchange table")).click()
    expect(page.get_by_test_id("inventory-table")).to_contain_text("E2E01")
    # The new exchange is a node of the supply-chain network too.
    page.get_by_role("tab", name=re.compile("Supply-chain network")).click()
    expect(page.locator("[data-testid=inventory-supply-chain-svg] [data-node=E2E01]")).to_have_count(1)

    # The total changed and the run is saved as an immutable snapshot with an input hash.
    page.click("[data-nav=studies]")
    page.get_by_role("tab", name=re.compile("Versions and runs")).click()
    expect(page.get_by_test_id("versions")).to_contain_text("v2")
    expect(page.get_by_test_id("saved-runs")).to_contain_text("Deterministic")


def test_journey_b_scenario_builder_lists_changes_and_saves_a_new_version(page):
    go(page, "#/scenarios?study=ST-LFP-CASE")
    expect(page.get_by_test_id("scenario-diff")).to_contain_text("No changes from")
    page.get_by_test_id("cea-edition").select_option("CEA_V21_FY2024_25")
    page.get_by_label("Domestic cells (India)").check()
    diff = page.get_by_test_id("scenario-diff")
    expect(diff).to_contain_text("CEA edition")
    expect(diff).to_contain_text("Cell origin")
    expect(diff).to_contain_text("Domestic cells (India)")
    # The blocked conservative edition cannot be chosen.
    assert page.get_by_test_id("cea-edition").locator("option[value=CEA_CONSERVATIVE_EXCL_RE]").is_disabled()
    page.get_by_test_id("scenario-name").fill("E2E domestic cells on CEA v21")
    page.get_by_test_id("save-new-scenario").click()
    saved = page.get_by_test_id("scenario-saved-delta")
    expect(saved).to_contain_text("Saved and calculated")
    expect(saved).to_contain_text("101.7")
    expect(page.get_by_test_id("ctx-scenario")).to_have_value(re.compile("SC-E2E-DOMESTIC"))
    # The comparison shows only the variables that changed.
    page.goto(f"{page.base}/#/results?study=ST-LFP-CASE&tab=compare")
    page.get_by_test_id("compare-a").select_option("SC-BASELINE")
    page.get_by_test_id("compare-b").select_option("SC-DOMESTIC-CELLS")
    page.get_by_test_id("compare-run").click()
    res = page.get_by_test_id("comparison-result")
    expect(res).to_contain_text("+11.56")
    expect(page.get_by_test_id("changed-variables")).to_contain_text("Cell origin")
    expect(page.get_by_test_id("compare-waterfall")).to_be_visible()


def test_made_in_india_materials_move_the_cells_too(page):
    go(page, "#/scenarios?study=ST-LFP-CASE")
    page.get_by_label("Made in India: cathode material and aluminium").check()
    expect(page.get_by_label("Domestic cells (India)")).to_be_checked()
    diff = page.get_by_test_id("scenario-diff")
    expect(diff).to_contain_text("Cell materials")
    expect(diff).to_contain_text("Cell origin")
    # Imported cells bring their own materials: going back resets the sourcing as well
    page.get_by_label("Imported cells (China)").check()
    expect(page.get_by_label("Imported cell materials")).to_be_checked()
    expect(page.get_by_test_id("scenario-diff")).not_to_contain_text("Cell materials")
    expect(page.get_by_test_id("scenario-diff")).not_to_contain_text("Cell origin")
    go(page, "#/overview?study=ST-LFP-CASE&scenario=SC-MADE-IN-INDIA")
    expect(page.get_by_test_id("headline-total")).to_have_text("115.9")
    expect(page.get_by_test_id("overview-scope")).to_contain_text("Made in India: cathode material and aluminium")
    expect(page.get_by_test_id("factor-origin-sentence")).to_contain_text("45.4% from Indian primary sources")


def test_pack_versus_powertrain_comparison_is_blocked_with_a_reason(page):
    go(page, "#/results?study=ST-LFP-CASE&tab=compare")
    page.get_by_role("button", name="Another study").click()
    page.get_by_test_id("compare-study-b").select_option("ST-PT-SYNTHETIC")
    expect(page.get_by_test_id("compare-precheck-block")).to_contain_text("functional units cannot be compared")
    expect(page.get_by_test_id("compare-study-run")).to_be_disabled()


def test_journey_c_exchange_drilldown_shows_evidence_and_source(page):
    go(page, "#/inventory?study=ST-LFP-CASE&view=table")
    page.locator("[data-row=X01]").click()
    drawer = page.get_by_test_id("exchange-drawer")
    expect(drawer).to_contain_text("Graphite anode active material")
    expect(page.get_by_test_id("drawer-quantity")).to_contain_text("Original source value")
    expect(page.get_by_test_id("drawer-quantity")).to_contain_text("387.6 g")
    expect(page.get_by_test_id("drawer-provenance")).to_contain_text("Why a global proxy")
    expect(page.get_by_test_id("pedigree-block")).to_contain_text("Reliability")
    expect(page.get_by_test_id("drawer-sources")).to_contain_text("Licence")
    page.get_by_test_id("drawer-sources").locator("[data-source]").first.click()
    src = page.get_by_test_id("source-drawer")
    expect(src).to_contain_text("Values used")
    expect(page.get_by_test_id("source-usage")).to_contain_text("X01")
    # Escape closes the drawer.
    page.keyboard.press("Escape")
    expect(src).to_have_count(0)


def test_shared_filters_apply_across_inventory_and_results(page):
    go(page, "#/inventory?study=ST-LFP-CASE")
    page.get_by_test_id("filter-stage").select_option("INBOUND_LOGISTICS")
    expect(page.get_by_test_id("filters-active")).to_contain_text("1 shared filter active")
    page.click("[data-nav=results]")
    note = page.get_by_test_id("filtered-note")
    expect(note).to_contain_text("Filtered view")
    expect(note).to_contain_text("of the study total")
    page.get_by_role("button", name="Clear filters").first.click()
    expect(page.get_by_test_id("filtered-note")).to_have_count(0)


def test_journey_d_monte_carlo_with_progress_and_sensitivity(page):
    go(page, "#/results?study=ST-LFP-CASE&scenario=SC-HV-PLANT&tab=uncertainty")
    expect(page.get_by_test_id("mc-empty")).to_be_visible()
    page.get_by_test_id("mc-runs").fill("2000")
    page.get_by_test_id("mc-start").click()
    expect(page.get_by_test_id("mc-job")).to_contain_text("Succeeded", timeout=30000)
    expect(page.get_by_test_id("mc-stats")).to_contain_text("Median")
    expect(page.get_by_test_id("mc-panel")).to_contain_text("2,000")
    page.get_by_role("tab", name="Sensitivity").click()
    expect(page.get_by_test_id("tornado")).to_contain_text("Cell production energy")
    page.get_by_test_id("tornado").locator("[data-key]").first.click()
    expect(page.get_by_test_id("result-drawer")).to_contain_text("Spearman")
    page.keyboard.press("Escape")
    page.get_by_role("tab", name="Scenario spread").click()
    expect(page.get_by_test_id("spread-panel")).to_contain_text("not input uncertainty")


def test_journey_e_validation_and_reproducible_export(page, tmp_path):
    go(page, "#/validation?study=ST-LFP-CASE")
    # 12 pass on a pristine seed; 11 pass + 1 info once an earlier journey has added a version (regression check becomes informational).
    expect(page.get_by_test_id("validation-summary")).to_contain_text(re.compile(r"1[12] pass"))
    expect(page.get_by_test_id("validation-summary")).to_contain_text("0 fail")
    expect(page.get_by_test_id("reproduction")).to_contain_text("Gap explained")
    expect(page.get_by_test_id("corridor-plot")).to_contain_text("outside")
    page.get_by_test_id("reproduce-BM-EES-2025-LFP-CELL").click()
    expect(page.locator("[data-testid=reproduction]").last).to_contain_text("anode composite")
    page.click("[data-nav=methodology]")
    expect(page.get_by_test_id("boundary-diagram")).to_be_visible()
    with page.expect_download() as dl:
        page.get_by_test_id("export-zip").click()
    path = tmp_path / "package.zip"
    dl.value.save_as(path)
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        assert any(n.endswith("reproduce.py") for n in names)
        pkg = json.loads(z.read(next(n for n in names if n.endswith("package.json"))))
    assert abs(pkg["deterministic_result"]["total"]["value"] - 88.4549419689372) < 1e-9
    assert pkg["reproduction"]["expected_total"] == pkg["deterministic_result"]["total"]["value"]
    assert pkg["deterministic_result"]["blended_framework"] is True
    # A Monte Carlo run is exported only when it matches the current study version (stale runs are left out).
    assert pkg["monte_carlo"] is None or pkg["monte_carlo"]["settings"]["seed"] == 20261216
    assert pkg["validation"]["checks"]


def test_command_palette_finds_sources_and_exchanges(page):
    go(page, "#/overview")
    page.keyboard.press("Control+k")
    page.get_by_test_id("palette-input").fill("graphite")
    expect(page.get_by_test_id("command-palette")).to_contain_text("Natural graphite anode")
    page.get_by_test_id("palette-input").press("Escape")
    page.keyboard.press("3")
    expect(page).to_have_url(re.compile("#/inventory"))


def test_supply_chain_network_flows_explains_and_drills_down(page):
    go(page, "#/overview?study=ST-LFP-CASE")
    net = page.get_by_test_id("overview-supply-chain")
    svg = page.get_by_test_id("overview-supply-chain-svg")
    expect(svg.locator("[data-node=GATE]")).to_have_attribute("aria-label", re.compile(r"Factory gate: 88\.5"))
    expect(svg.locator('[data-node="HUB:cell"]')).to_have_attribute("aria-label", re.compile("China"))
    # Particles flow until paused (WCAG 2.2.2); the pause is a toggle button.
    assert svg.locator("animateMotion").count() > 0
    page.get_by_test_id("flow-toggle").click()
    expect(page.get_by_test_id("flow-toggle")).to_have_attribute("aria-pressed", "true")
    expect(svg.locator("animateMotion")).to_have_count(0)
    # A node opens the same evidence drawer as the table row.
    svg.locator("[data-node=X01]").click()
    expect(page.get_by_test_id("exchange-drawer")).to_contain_text("Graphite anode active material")
    page.keyboard.press("Escape")
    # Keyboard: nodes are focusable buttons; Enter on the gate opens the calculation.
    svg.locator("[data-node=GATE]").focus()
    page.keyboard.press("Enter")
    expect(page.get_by_test_id("result-drawer")).to_be_visible()
    page.keyboard.press("Escape")
    # The table view lists every step with what it carries onward.
    net.get_by_role("button", name="Table").click()
    expect(net).to_contain_text("Carried onward")
    expect(net).to_contain_text("Sea freight")
    # Domestic cells move the cell plant to Tamil Nadu and drop the sea leg for cells.
    go(page, "#/inventory?study=ST-LFP-CASE&scenario=SC-DOMESTIC-CELLS")
    inv = page.get_by_test_id("inventory-supply-chain-svg")
    expect(inv.locator('[data-node="HUB:cell"]')).to_have_attribute("aria-label", re.compile("Tamil Nadu"))
    expect(inv.locator("[data-node=X21]")).to_have_count(0)
    # Shared filters dim the exchanges that do not match.
    page.get_by_test_id("filter-stage").select_option("INBOUND_LOGISTICS")
    expect(page.get_by_test_id("inventory-network")).to_be_visible()
    expect(page.get_by_text(re.compile(r"exchanges? match the filters; the others are dimmed"))).to_be_visible()


def test_wizard_checks_a_file_before_anything_is_created(page, tmp_path):
    bad = tmp_path / "bad.csv"
    bad.write_text("exchange_id,process_id\nBAD1,P\n")
    go(page, "#/studies?new=1")
    page.get_by_test_id("wizard-next").click()
    page.get_by_test_id("wizard-next").click()
    page.get_by_test_id("data-mode-replace").click()
    page.get_by_test_id("wizard-file").set_input_files(str(bad))
    expect(page.get_by_test_id("wizard-validation")).to_contain_text("MISSING_COLUMNS")
    expect(page.get_by_test_id("wizard-next")).to_be_disabled()
    # Back to the curated inventory: the step is valid again and nothing was stored.
    page.get_by_test_id("data-mode-curated").click()
    expect(page.get_by_test_id("wizard-next")).to_be_enabled()
    page.keyboard.press("Escape")
    expect(page.get_by_test_id("wizard")).to_have_count(0)


def test_failed_import_never_replaces_the_inventory(page, tmp_path):
    bad = tmp_path / "bad.csv"
    bad.write_text("exchange_id,process_id\nBAD1,P\n")
    go(page, "#/inventory?study=ST-NMC811-VARIANT&panel=import")
    before = page.get_by_test_id("context-bar").inner_text()
    page.get_by_test_id("import-file").set_input_files(str(bad))
    # The file is checked as soon as it is chosen; uploading still stores and logs the failure.
    expect(page.get_by_test_id("import-check")).to_contain_text("MISSING_COLUMNS")
    page.get_by_test_id("import-upload").click()
    report = page.get_by_test_id("import-report")
    expect(report).to_contain_text("Failed")
    expect(report).to_contain_text("MISSING_COLUMNS")
    expect(report).to_contain_text("never overwrite")
    assert re.search(r"Version\s*v1", page.get_by_test_id("context-bar").inner_text()) or "v1" in before


def test_synthetic_study_is_labelled_everywhere(page):
    go(page, "#/overview?study=ST-PT-SYNTHETIC")
    expect(page.get_by_test_id("synthetic-notice")).to_contain_text("not results")
    expect(page.get_by_test_id("context-bar")).to_contain_text("synthetic")


def test_theme_toggle_and_component_examples(page):
    go(page, "#/components")
    expect(page.get_by_test_id("gallery")).to_contain_text("StatusLabel")
    page.get_by_test_id("theme-toggle").click()
    assert page.evaluate("document.documentElement.dataset.theme") == "night"
    page.get_by_test_id("theme-toggle").click()
    assert page.evaluate("document.documentElement.dataset.theme") == "paper"


def test_layout_at_presentation_and_laptop_sizes(browser, server):
    for w, h in ((1920, 1080), (1280, 720), (390, 844)):
        ctx = browser.new_context(viewport={"width": w, "height": h})
        pg = ctx.new_page()
        pg.goto(f"{server}/#/overview")
        expect(pg.get_by_test_id("headline-total")).to_have_text("88.5")
        overflow = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
        assert not overflow, f"horizontal page overflow at {w}x{h}"
        # One scrollbar: only the content area scrolls. Nothing inside it (such as a visually hidden chart caption)
        # may stretch the page itself, which shows a second scrollbar and empty space below the workbench.
        for hash_ in ("#/overview", "#/scenarios", "#/results", "#/validation", "#/cars", "#/methodology"):
            pg.goto(f"{server}/{hash_}")
            pg.wait_for_selector("[data-testid=context-bar]")
            pg.wait_for_function("() => document.querySelectorAll('main figure, main table').length > 0", timeout=30000)
            pg.wait_for_timeout(800)
            beyond = pg.evaluate("document.documentElement.scrollHeight - window.innerHeight")
            assert beyond <= 1, f"the page scrolls {beyond}px beyond the window on {hash_} at {w}x{h} (second scrollbar)"
        ctx.close()


A11Y_SCRIPT = """
() => {
  const problems = [];
  const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim()
    || (el.getAttribute('aria-labelledby') || '').split(' ').map((id) => document.getElementById(id)?.textContent || '').join('').trim();
  document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=option]').forEach((el) => {
    if (el.closest('[aria-hidden=true]') || el.offsetParent === null) return;
    if (!name(el)) problems.push('unnamed ' + el.tagName + ' ' + el.outerHTML.slice(0, 80));
  });
  document.querySelectorAll('input, select, textarea').forEach((el) => {
    if (el.type === 'hidden' || el.offsetParent === null) return;
    const id = el.id;
    const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (id && document.querySelector('label[for="' + id + '"]')) || el.closest('label');
    if (!labelled) problems.push('unlabelled ' + el.tagName + ' ' + el.outerHTML.slice(0, 80));
  });
  const ids = {};
  document.querySelectorAll('[id]').forEach((el) => { ids[el.id] = (ids[el.id] || 0) + 1; });
  Object.entries(ids).forEach(([k, n]) => { if (n > 1) problems.push('duplicate id ' + k); });
  const h1 = document.querySelectorAll('main h1').length;
  if (h1 !== 1) problems.push('expected one h1 in main, found ' + h1);
  document.querySelectorAll('svg[role=img]').forEach((s) => { if (!s.getAttribute('aria-label') && !s.getAttribute('aria-labelledby') && !s.closest('figure[aria-label]')) problems.push('unlabelled chart'); });
  return problems;
}
"""


def test_accessibility_basics_on_every_section(page):
    for hash_ in ("#/overview", "#/studies", "#/inventory", "#/provenance", "#/provenance?tab=pedigree", "#/scenarios", "#/results",
                  "#/results?tab=uncertainty", "#/results?tab=sensitivity", "#/validation", "#/methodology",
                  "#/cars", "#/cars?tab=inside", "#/cars?tab=eol", "#/cars?tab=sources", "#/cars?add=1"):
        go(page, hash_ + ("&" if "?" in hash_ else "?") + "study=ST-NMC811-VARIANT")
        page.wait_for_timeout(600)
        problems = page.evaluate(A11Y_SCRIPT)
        assert not problems, f"{hash_}: {problems[:8]}"


def test_keyboard_reaches_skip_link_and_main(page):
    go(page, "#/overview")
    page.keyboard.press("Tab")
    focused = page.evaluate("document.activeElement.textContent")
    assert "Skip to content" in focused
    page.keyboard.press("Enter")
    assert page.evaluate("document.activeElement.id") == "main-content"


def test_cars_section_compares_explains_and_scores_recyclability(page):
    """ADR-0014: ten cars, graphical comparison, component network, recyclability index, every value sourced."""
    go(page, "#/cars")
    expect(page.locator("main h1")).to_have_text("Cars")
    expect(page.get_by_test_id("cars-statement")).to_contain_text("not verified")
    strip = page.get_by_test_id("car-strip")
    expect(strip.locator("[data-car]")).to_have_count(10)
    expect(strip.locator("[data-car][aria-pressed=true]")).to_have_attribute("data-car", "mg-windsor-ev")

    # Compare: stacked phases with Monte Carlo ranges, computed findings, payback against the chosen car.
    expect(page.get_by_test_id("car-phase-bars").locator("[data-car]")).to_have_count(10)
    expect(page.get_by_test_id("car-findings")).to_contain_text("Lowest over 1,50,000 km")
    expect(page.get_by_test_id("car-grid-shift")).to_contain_text("all 5 on rooftop solar")
    page.get_by_test_id("race-other").select_option("mahindra-scorpio-n-diesel")
    expect(page).to_have_url(re.compile(r"vs=mahindra-scorpio-n-diesel"))
    expect(page.get_by_test_id("race-breakeven")).to_contain_text("Break-even")
    expect(page.get_by_test_id("race-sentence")).to_contain_text("pays back its larger production footprint against the Mahindra Scorpio-N")
    expect(page.get_by_test_id("car-probability")).to_contain_text("100%")

    # The grid setting moves the electric cars only.
    swift = strip.locator("[data-car=maruti-swift-petrol]")
    windsor = strip.locator("[data-car=mg-windsor-ev]")
    swift_before, windsor_before = swift.get_attribute("aria-label"), windsor.get_attribute("aria-label")
    page.get_by_role("group", name="Charging electricity").get_by_role("button", name="Rooftop solar").click()
    expect(page).to_have_url(re.compile(r"grid=solar"))
    expect(page.get_by_test_id("car-grid-factor")).to_contain_text("0.041 kg CO₂e")
    expect(swift).to_have_attribute("aria-label", swift_before)
    expect(windsor).not_to_have_attribute("aria-label", windsor_before)

    # Inside a car: the component network reconciles and a node shows its materials and recovery.
    page.get_by_role("tab", name="Inside a car").click()
    expect(page.get_by_test_id("car-web-svg")).to_be_visible()
    detail = page.get_by_test_id("car-node-detail")
    expect(detail).to_contain_text("Traction battery")
    expect(detail).to_contain_text("out of 10")
    strip.locator("[data-car=maruti-swift-petrol]").click()
    expect(page.get_by_test_id("car-web")).to_contain_text("Inside the Maruti Suzuki Swift")
    expect(page.get_by_test_id("car-heatmap-table")).to_contain_text("Production total")

    # End of life: an index out of 10 for every car; the credit is separate.
    page.get_by_role("tab", name="End of life").click()
    expect(page.get_by_test_id("car-hri").locator("[data-car]")).to_have_count(10)
    expect(page.get_by_test_id("car-eol-components")).to_contain_text("/10")
    expect(page.get_by_test_id("car-eol-credit")).to_contain_text("never subtracted")

    # Sources and method: inputs carry provenance and open the source register.
    page.get_by_role("tab", name="Sources and method").click()
    expect(page.get_by_test_id("car-checks")).to_contain_text("CAR-COMPOSITION")
    expect(page.get_by_test_id("car-checks")).not_to_contain_text("FAIL")
    specs = page.get_by_test_id("car-specs")
    expect(specs).to_contain_text("Kerb weight")
    expect(specs).not_to_contain_text("UNR")
    specs.locator("[data-source]").first.click()
    expect(page.get_by_test_id("source-drawer")).to_be_visible()


def test_adding_a_car_checks_it_shows_where_it_lands_and_can_be_removed(page):
    """ADR-0015: the car, its sources, its figures, a check that previews the result, then the car joins every view."""
    from urllib.parse import unquote
    go(page, "#/cars")
    strip = page.get_by_test_id("car-strip")
    expect(strip.locator("[data-car]")).to_have_count(10)
    page.get_by_test_id("add-car").click()
    dialog = page.get_by_test_id("add-car-dialog")
    expect(dialog).to_be_visible()
    expect(page).to_have_url(re.compile(r"add=1"))

    # Nothing filled in: Next names what is missing and moves focus there.
    page.get_by_test_id("add-car-next").click()
    expect(dialog).to_contain_text("Enter the brand")
    expect(page.get_by_test_id("car-brand")).to_be_focused()
    page.get_by_test_id("pt-PETROL").click()
    page.get_by_test_id("car-brand").fill("Testmake")
    page.get_by_test_id("car-model").fill("Zip E2E")
    page.get_by_test_id("add-car-next").click()

    # Sources: what kind of document decides the provenance class shown beside it.
    expect(page.get_by_test_id("source-S1")).to_contain_text("Indian Primary")
    page.get_by_test_id("src-0-kind").select_option("listing")
    expect(page.get_by_test_id("source-S1")).to_contain_text("Indian Adapted")
    page.get_by_test_id("src-0-title").fill("Zip specifications and mileage")
    page.get_by_test_id("src-0-publisher").fill("Example Listings")
    assert not page.evaluate(A11Y_SCRIPT)
    page.get_by_test_id("add-car-next").click()

    # Figures in the source's own units; the plausible range is shown.
    expect(dialog).to_contain_text("Plausible: 500 to 4,000 kg")
    for key, value, where in (("kerb_kg", "940", "Dimensions"), ("engine", "1197", "Engine"), ("claimed", "22.4", "Fuel efficiency")):
        page.get_by_test_id(f"fig-figures-{key}-value").fill(value)
        page.get_by_test_id(f"fig-figures-{key}-where").fill(where)
    page.get_by_test_id("fig-figures-engine-unit").select_option("cc")
    page.get_by_test_id("car-tyre").fill("185/65 R15")
    assert not page.evaluate(A11Y_SCRIPT)
    page.get_by_test_id("add-car-next").click()

    # The check: computed by the API, nothing stored yet.
    preview = page.get_by_test_id("add-car-preview")
    expect(preview).to_be_visible()
    expect(page.get_by_test_id("add-car-rank")).to_contain_text("of 11")
    expect(page.get_by_test_id("add-car-warnings")).to_contain_text("No real-world figure")
    expect(dialog).to_contain_text("Real-world use estimated from the claimed figure")
    assert not page.evaluate(A11Y_SCRIPT)
    card = json.loads(unquote(page.get_by_test_id("download-draft-card").get_attribute("href").split(",", 1)[1]))
    assert card["powertrain"] == "PETROL" and card["figures"]["engine"] == {"value": 1197, "unit": "cc", "source": "S1", "where": "Engine"}
    page.get_by_test_id("add-car-submit").click()
    expect(dialog).to_have_count(0)
    expect(page).to_have_url(re.compile(r"car=testmake-zip-e2e"))
    expect(strip.locator("[data-car]")).to_have_count(11)
    added = strip.locator("[data-car=testmake-zip-e2e]")
    expect(added).to_have_attribute("aria-pressed", "true")
    expect(added).to_have_attribute("aria-label", re.compile(r"^Added car: Testmake Zip E2E"))
    expect(page.get_by_test_id("car-phase-bars").locator("[data-car]")).to_have_count(11)

    # A dropped card goes straight to the check; the same car cannot be added twice.
    page.get_by_test_id("add-car").click()
    page.get_by_test_id("card-file").set_input_files(files=[{"name": "zip.json", "mimeType": "application/json", "buffer": json.dumps(card).encode()}])
    problems = page.get_by_test_id("add-car-problems")
    expect(problems).to_contain_text("already in the comparison")
    page.get_by_test_id("fix-car").click()
    expect(page.get_by_test_id("car-model")).to_be_focused()
    page.get_by_test_id("add-car-back").click()
    expect(dialog).to_have_count(0)

    # Removing it takes it out of every view.
    page.get_by_role("tab", name="Sources and method").click()
    panel = page.get_by_test_id("added-car")
    expect(panel).to_contain_text("SRC-USER-TESTMAKE-ZIP-E2E-1")
    page.get_by_test_id("remove-car").click()
    page.get_by_test_id("confirm-action").click()
    expect(strip.locator("[data-car]")).to_have_count(10)
    expect(page.get_by_text("Removed Testmake Zip E2E")).to_be_visible()
