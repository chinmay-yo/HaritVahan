// Builds docs/presentation/HaritVahan_Grand_Finale.pptx (20 slides) from deck_data.json and docs/screenshots.
// deck_data.json is exported from the running API (see docs/presentation/README.md), so every figure matches the workbench.
// Usage: NODE_PATH=<dir containing pptxgenjs> node docs/presentation/build_deck.cjs
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");

const ROOT = path.resolve(__dirname, "..", "..");
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "deck_data.json"), "utf8"));
const SHOT = (n) => path.join(ROOT, "docs", "screenshots", n);
const OUT = path.join(__dirname, "HaritVahan_Grand_Finale.pptx");

const THEME = {
  name: "HaritVahan Dyed Data",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1A2622", lt1: "FFFFFF", dk2: "3A4843", lt2: "EEF1EE",
    accent1: "22704F", accent2: "2E3F95", accent3: "AD7A0B", accent4: "6A7581", accent5: "B8215E", accent6: "9A4A0B",
    hlink: "2E3F95", folHlink: "6A7581",
  },
};
// Hex copies of the theme colours for options that only accept hex (chart colours, grid lines, table fills).
const HEX = { ink: "1A2622", ink2: "3A4843", muted: "56645E", rule: "CBD3CE", grid: "DDE3DF", paper: "EEF1EE", white: "FFFFFF",
  harit: "22704F", ip: "2E3F95", ia: "AD7A0B", gp: "6A7581", syn: "B8215E", warn: "9A4A0B", fail: "B42318", soft: "C7D1CC" };

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.title = "HaritVahan: India-adjusted, auditable LCA workbench";
pres.author = "Team HaritVahan, IIIT Nagpur";
pres.subject = "Green Auto India, EV Infra and Green Mobility AI Challenge (MHI / ICAT), Techfest 2026-27";
pres.company = "IIIT Nagpur";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;

const BODY = 14, SMALL = 12, NOTE = 11;
const X0 = 0.6, CW = 12.13, TOP = 1.6;

// ---------- layouts ----------
const footer = (dark) => [{ text: { text: "HaritVahan | Team EV-C3F43208A263 | IIIT Nagpur", options: { x: X0, y: 7.02, w: 7.5, h: 0.3, fontSize: 10, color: dark ? C.background2 : C.text2, margin: 0 } } }];
pres.defineSlideMaster({
  title: "HV_TITLE",
  background: { color: HEX.ink },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 1.55, w: 8.7, h: 2.0, fontSize: 54, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.8, y: 3.75, w: 8.7, h: 1.3, fontSize: 22, color: C.background2, valign: "top", align: "left", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "HV_CONTENT",
  background: { color: HEX.white },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.35, w: CW, h: 1.1, fontSize: 32, bold: true, color: C.text1, valign: "top", align: "left", margin: 0 }, text: "" } },
    ...footer(false),
  ],
  slideNumber: { x: 12.13, y: 7.02, w: 0.6, h: 0.3, fontSize: 10, color: HEX.muted, align: "right" },
});
pres.defineSlideMaster({
  title: "HV_DARK",
  background: { color: HEX.ink },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.35, w: CW, h: 1.1, fontSize: 32, bold: true, color: C.background1, valign: "top", align: "left", margin: 0 }, text: "" } },
    ...footer(true),
  ],
  slideNumber: { x: 12.13, y: 7.02, w: 0.6, h: 0.3, fontSize: 10, color: HEX.soft, align: "right" },
});

// ---------- helpers ----------
let objN = 0;
const nm = (s) => `${s}-${++objN}`;
function text(slide, t, o) {
  slide.addText(t, { isTextBox: true, margin: 0, fontSize: BODY, color: C.text1, valign: "top", objectName: nm("text"), ...o });
}
function card(slide, x, y, w, h, fill = HEX.paper, line) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: line ? { color: line, width: 0.75 } : { type: "none" }, objectName: nm("card") });
}
function chip(slide, x, y, label, fill, w = 0.5) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: 0.3, rectRadius: 0.05, fill: { color: fill }, line: { type: "none" }, objectName: nm("chip") });
  slide.addText(label, { isTextBox: true, x, y, w, h: 0.3, fontSize: SMALL, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, objectName: nm("chip-text") });
}
function arrow(slide, x, y, color = HEX.ink2) {
  slide.addShape(pres.shapes.ISOSCELES_TRIANGLE, { x, y, w: 0.16, h: 0.13, rotate: 90, fill: { color }, line: { type: "none" }, objectName: nm("arrow") });
}
function stat(slide, x, y, w, big, label, color = C.text1, bigSize = 40, labelH = 0.8) {
  text(slide, big, { x, y, w, h: 0.7, fontSize: bigSize, bold: true, color, fontFace: THEME.headFontFace, valign: "bottom" });
  text(slide, label, { x, y: y + 0.78, w, h: labelH, color: C.text2 });
}
function shot(slide, file, x, y, w, alt, ratio = 1.6) {
  const h = w / ratio;
  slide.addShape(pres.shapes.RECTANGLE, { x: x - 0.02, y: y - 0.02, w: w + 0.04, h: h + 0.04, fill: { color: HEX.rule }, line: { type: "none" }, objectName: nm("frame") });
  slide.addImage({ path: SHOT(file), x, y, w, h, altText: alt, objectName: nm("screenshot") });
  return h;
}
function battery(slide, tag) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 9.95, y: 2.2, w: 2.5, h: 1.85, rectRadius: 0.1, fill: { type: "none" }, line: { color: HEX.white, width: 3 }, objectName: `battery-${tag}` });
  slide.addShape(pres.shapes.RECTANGLE, { x: 12.45, y: 2.82, w: 0.22, h: 0.6, fill: { color: HEX.white }, line: { type: "none" }, objectName: `battery-terminal-${tag}` });
  [[HEX.ip, "IP"], [HEX.ia, "IA"], [HEX.gp, "GP"]].forEach(([c, l], i) => {
    slide.addShape(pres.shapes.RECTANGLE, { x: 10.2 + i * 0.72, y: 2.45, w: 0.6, h: 1.35, fill: { color: c }, line: { type: "none" }, objectName: `battery-cell-${l}-${tag}` });
    text(slide, l, { x: 10.2 + i * 0.72, y: 3.42, w: 0.6, h: 0.3, fontSize: SMALL, bold: true, color: C.background1, align: "center" });
  });
}
// Shared chart styling: identical label fonts, sizes and colours on every chart.
const AX = () => ({ catAxisLabelColor: HEX.muted, valAxisLabelColor: HEX.muted, catAxisLabelFontSize: NOTE, valAxisLabelFontSize: NOTE, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
  valGridLine: { color: HEX.grid, size: 0.75 }, catGridLine: { style: "none" }, dataLabelFontFace: "+mn-lt", dataLabelFontSize: NOTE, dataLabelColor: HEX.ink,
  titleFontFace: "+mn-lt", titleFontSize: 13, titleColor: HEX.ink, catAxisLineShow: true, catAxisLineColor: HEX.rule, valAxisLineShow: false, showTitle: true });
const HBAR = () => ({ ...AX(), barDir: "bar", catAxisOrientation: "maxMin", valAxisHidden: true, valGridLine: { style: "none" }, showValue: true, dataLabelPosition: "outEnd", showLegend: false, barGapWidthPct: 45 });
const fmt1 = (v) => v.toFixed(1).replace("-", "−");
const pct = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}%`;
const scen = Object.fromEntries(D.scenarios.map((s) => [s.id, s]));
const base = D.baseline.total;
const prov = Object.fromEntries(D.baseline.prov.map(([k, sh]) => [k, sh]));
const provDom = Object.fromEntries(D.domestic_prov.map(([k, sh]) => [k, sh]));
const provMii = Object.fromEntries(D.mii.prov.map(([k, sh]) => [k, sh]));
const originMii = Object.fromEntries(D.origin.mii.map(([k, sh]) => [k, sh]));
const p1 = (v) => (v * 100).toFixed(1) + "%";
// Test counts at the release commit (docs/verification.md).
const TESTS = { python: 209, browser: 20, web: 31 };
TESTS.total = TESTS.python + TESTS.browser + TESTS.web;

// ===================================================================== 1. Title
pres.addSection({ title: "Why it matters" });
let s = pres.addSlide({ masterName: "HV_TITLE", sectionTitle: "Why it matters" });
s.addText("HaritVahan", { placeholder: "title" });
s.addText("An India-adjusted, auditable LCA workbench for EV battery packs and electric powertrains", { placeholder: "body" });
text(s, [
  { text: "Team HaritVahan, Indian Institute of Information Technology Nagpur", options: { breakLine: true } },
  { text: "Team ID EV-C3F43208A263 | Challenge 2: Green Auto India", options: { breakLine: true } },
  { text: "EV Infra & Green Mobility AI Challenge (MHI / ICAT), Techfest 2026-27 | Grand finale, 16–18 Dec 2026" },
], { x: 0.8, y: 5.4, w: 9.0, h: 1.1, color: C.background2, lineSpacingMultiple: 1.15 });
battery(s, "title");
text(s, "Indian Primary, Indian Adapted, Global Proxy: every number says which it is", { x: 9.95, y: 4.25, w: 2.75, h: 0.8, fontSize: SMALL, color: C.background2 });
s.addNotes("HaritVahan is an analyst workbench, not an EV dashboard. It computes a cradle-to-gate greenhouse-gas result for a battery pack or an electric powertrain, adapts it to India, and shows how much of the number rests on Indian, adapted and global data. The battery mark is the idea in one picture: three kinds of evidence, always labelled.");

// ===================================================================== 2. Problem
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Why it matters" });
s.addText("Global-average LCAs miss what makes\nan Indian EV battery different", { placeholder: "title" });
stat(s, X0, TOP, 2.9, "0.675", "tCO₂/MWh, India's grid factor (CEA v22.0, FY 2025-26), down 12.8% from FY 2013-14", C.accent2);
stat(s, 3.7, TOP, 2.9, "19–34%", "lower lifetime GHG for a BEV than a petrol car in India, against 66–69% in Europe", C.accent1);
stat(s, X0, 3.45, 2.9, "about 3/4", "of variance in Indian car LCAs is explained by three variables, including grid intensity", C.text1);
stat(s, 3.7, 3.45, 2.9, "up to 37%", "share of BEV life-cycle GHG from manufacturing (ITF-OECD Indian case study)", C.accent6);
text(s, "India imports most Li-ion cells today while domestic capacity ramps up, and the Battery Waste Management Rules 2022 impose producer responsibility for recycling. Both change what “India-specific” means for a battery.",
  { x: X0, y: 5.3, w: 6.0, h: 1.05, color: C.text2 });
s.addChart(pres.charts.BAR, [{ name: "CEA weighted average", labels: D.cea_series.map((p) => `FY ${p.fy}`), values: D.cea_series.map((p) => p.value) }], {
  ...AX(), x: 7.0, y: 1.5, w: 5.73, h: 4.55, barDir: "col", chartColors: [HEX.gp, HEX.ip, HEX.ip, HEX.ink], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.000",
  valAxisMinVal: 0.5, valAxisMaxVal: 0.8, valAxisMajorUnit: 0.05, valAxisLabelFormatCode: "0.00", showLegend: false, title: "India grid emission factor by CEA edition (tCO₂/MWh)", barGapWidthPct: 60 });
text(s, "Axis starts at 0.5; later CEA editions can restate earlier years. Sources: CEA CO₂ Baseline Database v20–v22; ICCT (2021); ICCT and IIT Roorkee review of six Indian car LCAs; ITF-OECD; BWMR 2022.",
  { x: 7.0, y: 6.15, w: 5.73, h: 0.65, fontSize: NOTE, color: C.text2 });
s.addNotes("Three facts from our round-one abstract. The grid factor has fallen in every CEA edition, so the edition and year visibly change results. India-specific conclusions differ sharply from Europe. And manufacturing is a large share of a BEV's footprint. A global-average LCA hides all of this.");

// ===================================================================== 3. What we built
pres.addSection({ title: "What we built" });
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "What we built" });
s.addText("From source document to defensible number", { placeholder: "title" });
const pillars = [
  ["Evidence register", `${D.register_sources} source records. Every model value is read from the register by key, with a page or table locator. Licences are recorded; restricted sources are cited, never redistributed.`],
  ["India-adjusted engine", "GWP100 (IPCC AR6) as Σ A × EF. CEA electricity corrected to delivered power; cell-origin, Made-in-India sourcing, chemistry, freight and recycled-content scenarios; end of life kept separate."],
  ["Uncertainty and validation", "Pedigree-based spreads, a 10,000-run Monte Carlo with a fixed seed, rank-correlation drivers, 17 automated checks and a benchmark reproduced component by component."],
  ["Analyst workbench", "Nine sections, including a cradle-to-grave comparison of ten popular cars; a persistent study context, an animated supply-chain network, a guided study wizard, a table behind every chart and drill-down to the source."],
];
pillars.forEach(([h, b], i) => {
  const x = X0 + i * 3.08;
  card(s, x, TOP, 2.89, 3.1);
  text(s, h, { x: x + 0.2, y: TOP + 0.2, w: 2.5, h: 0.65, fontSize: 18, bold: true, fontFace: THEME.headFontFace });
  text(s, b, { x: x + 0.2, y: TOP + 0.92, w: 2.5, h: 2.05, color: C.text2 });
});
[[String(D.exchanges), "exchanges in the LFP case study"], [String(D.factors.total), `emission factors, ${D.factors.indian} of them Indian`], ["10", "popular cars compared, cradle to grave"], [String(TESTS.total), "automated tests: domain, API, browser"]].forEach(([n, l], i) => {
  stat(s, X0 + i * 3.08, 4.95, 2.89, n, l, C.accent1, 36, 0.55);
});
s.addNotes("Four pieces that only make sense together. The register makes every number traceable; the engine adapts it to India; uncertainty and validation tell you how much to trust it; and the workbench lets a reviewer challenge any number in a few clicks. Three product systems ship: the LFP case study, an NMC811 variant and a synthetic powertrain that exercises the schema.");

// ===================================================================== 4. Headline result
s = pres.addSlide({ masterName: "HV_DARK", sectionTitle: "What we built" });
s.addText(`Case study: ${fmt1(base)} kg CO₂e per kWh of pack,\nand what it rests on`, { placeholder: "title" });
text(s, fmt1(base), { x: X0, y: TOP, w: 3.0, h: 1.3, fontSize: 88, bold: true, fontFace: THEME.headFontFace, color: C.background1, valign: "bottom" });
text(s, [{ text: "kg CO₂e", options: { bold: true, fontSize: 22, breakLine: true } }, { text: "per kWh of nominal pack energy" }], { x: 3.65, y: 2.15, w: 3.15, h: 0.75, color: C.background1 });
text(s, `LFP e-2W/3W pack assembled in Tamil Nadu, cells imported from China, CEA v22.0 with all-India T&D losses. Cell-level subtotal ${fmt1(D.baseline.cell)}.`,
  { x: X0, y: 3.05, w: 6.2, h: 0.7, color: C.background2 });
text(s, [{ text: `Monte Carlo median ${fmt1(D.mc.median)}; 5th–95th percentile ${fmt1(D.mc.p5)}–${fmt1(D.mc.p95)}`, options: { bold: true, breakLine: true } },
  { text: `${D.mc.runs.toLocaleString("en-IN")} runs, seed ${D.mc.seed}, pedigree-based input distributions`, options: { fontSize: SMALL } }], { x: X0, y: 3.85, w: 6.2, h: 0.7, color: C.background1 });
s.addChart(pres.charts.BAR, [
  { name: "Indian Primary (IP)", labels: ["Baseline"], values: [prov.INDIAN_PRIMARY * 100] },
  { name: "Indian Adapted (IA)", labels: ["Baseline"], values: [prov.INDIAN_ADAPTED * 100] },
  { name: "Global Proxy (GP)", labels: ["Baseline"], values: [prov.GLOBAL_PROXY * 100] },
], { x: 0.45, y: 4.65, w: 6.5, h: 1.15, barDir: "bar", barGrouping: "percentStacked", chartColors: [HEX.ip, HEX.ia, HEX.gp], showLegend: true, legendPos: "b", legendFontSize: NOTE, legendFontFace: "+mn-lt", legendColor: HEX.white,
  catAxisHidden: true, valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" }, showValue: true, dataLabelPosition: "ctr", dataLabelFormatCode: '[<1]"";0.0',
  dataLabelColor: HEX.white, dataLabelFontSize: NOTE, dataLabelFontFace: "+mn-lt", dataLabelFontBold: true, plotArea: { fill: { color: HEX.ink } }, chartArea: { fill: { color: HEX.ink } } });
text(s, `Provenance share, weighted by contribution: ${p1(prov.INDIAN_ADAPTED)} Indian Adapted (pack steel and stainless from Indian data, road freight), ${p1(prov.GLOBAL_PROXY)} Global Proxy, because these cells are made in China. Made in India: ${p1(provMii.INDIAN_ADAPTED)} Indian data.`,
  { x: X0, y: 5.9, w: 6.2, h: 0.85, fontSize: SMALL, color: C.background2 });
shot(s, "01-overview.png", 7.13, TOP, 5.6, `Workbench overview showing the ${fmt1(base)} kg CO2e per kWh result, the Monte Carlo distribution, the provenance strip with the emission-factor line, and the start of the supply-chain network`);
text(s, "Overview: the result first, then the Monte Carlo distribution, the provenance mix, the supply-chain network, the largest contributions and validation.", { x: 7.13, y: 5.25, w: 5.6, h: 0.6, fontSize: SMALL, color: C.background2 });
s.addNotes(`This is the number we defend: ${fmt1(base)} kilograms of CO2-equivalent per kilowatt-hour of pack, with cells imported from China as most packs are today. The Monte Carlo interval is ${Math.round(D.mc.p5)} to ${Math.round(D.mc.p95)}. Because the cells and their materials are made in China, ${p1(prov.GLOBAL_PROXY)} rests on global proxies, and we say so. Everything made in India already uses Indian data: the pack steel from the Ministry of Steel average, the stainless parts from Jindal Stainless, and the trucks. When the cells, cathode material and aluminium are made in India, ${p1(provMii.INDIAN_ADAPTED)} of the result rests on Indian data.`);

// ===================================================================== 5. Scope and boundary
pres.addSection({ title: "Method" });
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Method" });
s.addText("Cradle-to-gate per kWh of pack; nothing\npast the factory gate is added", { placeholder: "title" });
const stageNames = { RAW_MATERIAL_EXTRACTION: "Raw-material extraction", MATERIAL_PROCESSING: "Material processing", CELL_COMPONENT_MANUFACTURE: "Cell and component manufacture", PACK_POWERTRAIN_ASSEMBLY: "Pack assembly", INBOUND_LOGISTICS: "Inbound logistics" };
card(s, X0, TOP, 8.55, 2.65);
text(s, "Core result: cradle-to-gate GWP100, kg CO₂e per kWh of pack", { x: 0.8, y: 1.7, w: 8.1, h: 0.32, fontSize: 13, bold: true, color: C.text2 });
D.baseline.stages.forEach(([k, v, sh, note], i) => {
  const x = 0.8 + i * 1.66;
  s.addShape(pres.shapes.RECTANGLE, { x, y: 2.12, w: 1.5, h: 1.3, fill: { color: HEX.white }, line: { color: HEX.ink, width: 1 }, objectName: nm("stage") });
  text(s, stageNames[k], { x: x + 0.1, y: 2.2, w: 1.32, h: 0.45, fontSize: SMALL, bold: true });
  const zero = v === 0;
  const val = zero ? (note && /unresolved/i.test(note) ? "Unresolved (X20): excluded, flagged" : "Inside aggregated material datasets") : fmt1(v);
  text(s, val, { x: x + 0.1, y: 2.82, w: 1.32, h: 0.52, fontSize: zero ? NOTE : 20, bold: !zero, color: zero ? (/unresolved/i.test(note || "") ? C.accent6 : C.text2) : C.text1, fontFace: zero ? THEME.bodyFontFace : THEME.headFontFace });
  if (i < 4) arrow(s, x + 1.51, 2.71);
});
text(s, "Factory gate: pack-assembly plant in the Tamil Nadu EV cluster (Hosur/Krishnagiri), an assumption", { x: 0.8, y: 3.6, w: 8.2, h: 0.5, fontSize: SMALL, color: C.text2 });
s.addShape(pres.shapes.LINE, { x: 9.38, y: TOP, w: 0, h: 2.65, line: { color: HEX.ink, width: 2.5 }, objectName: "gate-line" });
text(s, "Gate", { x: 9.5, y: TOP, w: 1.0, h: 0.3, fontSize: SMALL, bold: true });
["Use phase", "Maintenance", `End of life: separate extension, net ${fmt1(D.eol.net)} at 90% recovery`].forEach((t, i) => {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 9.6, y: 2.0 + i * 0.75, w: 3.13, h: 0.62, rectRadius: 0.06, fill: { color: HEX.white }, line: { color: HEX.gp, width: 1, dashType: "dash" }, objectName: nm("outside") });
  text(s, t, { x: 9.75, y: 2.0 + i * 0.75, w: 2.88, h: 0.62, fontSize: SMALL, color: C.text2, valign: "middle" });
});
const scopeRows = [
  ["Functional unit", "Pack: 1 kWh of nominal pack energy. Powertrain: one representative e-2W powertrain, plus a per-kg figure. The two are never compared."],
  ["Impact method", "GWP100, IPCC AR6 WG1 Table 7.15: CO₂ 1, CH₄ fossil 29.8, CH₄ non-fossil 27.0, N₂O 273"],
  ["Cut-off", "Flows under about 1% of mass and of GHG, only with evidence. Four logged exclusions (three cut-off, one design choice), listed in every export."],
  ["Gaps", "Unresolved exchanges are excluded with a warning and listed, never counted as zero."],
];
s.addTable(scopeRows.map(([a, b]) => [{ text: a, options: { bold: true, color: HEX.ink } }, { text: b, options: { color: HEX.ink2 } }]), {
  x: X0, y: 4.5, w: CW, colW: [2.2, 9.93], fontSize: BODY, fontFace: THEME.bodyFontFace, border: { type: "solid", pt: 0.75, color: HEX.rule }, rowH: 0.42, valign: "middle", margin: [0.04, 0.1, 0.04, 0.1], objectName: "scope-table" });
s.addNotes("The boundary follows the abstract: five core stages up to the pack-assembly gate. Use phase and maintenance stay outside; end of life is an extension reported beside the total, never inside it. Raw-material extraction sits inside aggregated material datasets, so we say so instead of showing a silent zero. Pack-assembly electricity is the one unresolved input.");

// ===================================================================== 6. Provenance
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Method" });
s.addText("Every input carries its provenance; results\nshow the mix by contribution", { placeholder: "title" });
const classes = [
  ["IP", HEX.ip, "Indian Primary", "A traceable Indian measurement or dataset directly supports the exchange.", "Required: an Indian source for both the quantity and the factor."],
  ["IA", HEX.ia, "Indian Adapted", "A global or secondary value adjusted with a documented Indian parameter.", "Required: method, Indian parameters, equation and references; the original value is kept."],
  ["GP", HEX.gp, "Global Proxy", "A global value used because no defensible Indian replacement exists yet.", "Required: why no Indian value exists, and which Indian data would replace it."],
];
classes.forEach(([code, color, title, def, req], i) => {
  const x = X0 + i * 4.1;
  card(s, x, TOP, 3.93, 2.7);
  chip(s, x + 0.25, TOP + 0.25, code, color);
  text(s, title, { x: x + 0.9, y: TOP + 0.2, w: 2.9, h: 0.42, fontSize: 18, bold: true, fontFace: THEME.headFontFace });
  text(s, def, { x: x + 0.25, y: TOP + 0.8, w: 3.43, h: 0.95 });
  text(s, req, { x: x + 0.25, y: TOP + 1.8, w: 3.43, h: 0.8, fontSize: SMALL, color: C.text2 });
});
text(s, [
  { text: "Share method. ", options: { bold: true } },
  { text: "Each class's share is its positive characterised contributions divided by all positive contributions in the core boundary, attributed per factor component. Credits never enter the denominator; row counts are never used.", options: { breakLine: true } },
], { x: X0, y: 4.6, w: 6.45, h: 1.25 });
text(s, "Rules enforced on import and in the UI: nothing defaults to Indian Primary; Indian Adapted needs an adaptation note; Global Proxy needs a reason and a future data target; synthetic values carry their own label.",
  { x: X0, y: 5.9, w: 6.45, h: 0.85, fontSize: SMALL, color: C.text2 });
s.addChart(pres.charts.BAR, [
  { name: "Indian Primary", labels: ["Baseline", "Domestic cells", "Made in India"], values: [prov.INDIAN_PRIMARY * 100, provDom.INDIAN_PRIMARY * 100, provMii.INDIAN_PRIMARY * 100] },
  { name: "Indian Adapted", labels: ["Baseline", "Domestic cells", "Made in India"], values: [prov.INDIAN_ADAPTED * 100, provDom.INDIAN_ADAPTED * 100, provMii.INDIAN_ADAPTED * 100] },
  { name: "Global Proxy", labels: ["Baseline", "Domestic cells", "Made in India"], values: [prov.GLOBAL_PROXY * 100, provDom.GLOBAL_PROXY * 100, provMii.GLOBAL_PROXY * 100] },
], { ...AX(), x: 7.25, y: 4.45, w: 5.48, h: 1.8, barDir: "bar", barGrouping: "percentStacked", chartColors: [HEX.ip, HEX.ia, HEX.gp], showLegend: true, legendPos: "b", legendFontSize: NOTE, legendFontFace: "+mn-lt", legendColor: HEX.ink,
  valAxisHidden: true, valGridLine: { style: "none" }, showValue: true, dataLabelPosition: "ctr", dataLabelFormatCode: '[<1]"";0.0"%"', dataLabelColor: HEX.white, dataLabelFontBold: true,
  title: "Share of the result by provenance class", catAxisOrientation: "maxMin", barGapWidthPct: 40 });
text(s, `Indian Adapted: ${p1(prov.INDIAN_ADAPTED)} baseline, ${p1(provDom.INDIAN_ADAPTED)} domestic cells, ${p1(provMii.INDIAN_ADAPTED)} Made in India. Emission factors alone: ${p1(originMii.INDIAN_PRIMARY)} Indian Primary in Made in India.`,
  { x: 7.25, y: 6.28, w: 5.48, h: 0.55, fontSize: NOTE, color: C.text2 });
s.addNotes(`The three classes from the abstract, with the evidence each one requires. Shares are weighted by contribution at factor-component level, which is stricter than labelling whole exchanges. In the baseline the pack steel, stainless parts and road freight are adapted: Indian factors on global design quantities. Making cells in India lifts the adapted share to ${p1(provDom.INDIAN_ADAPTED)}. Making the cathode material and aluminium in India too lifts it to ${p1(provMii.INDIAN_ADAPTED)}, using the CCTS intensities of all eight Indian smelters and an India-specific cathode study. Indian Primary stays at zero because no quantity is an Indian measurement yet. A second lens, the emission factors alone, shows ${p1(originMii.INDIAN_PRIMARY)} from Indian primary sources.`);

// ===================================================================== 7. Traceability
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Method" });
s.addText("No number enters the model without\na source and a page reference", { placeholder: "title" });
const flow = [
  ["Source register", `${D.register_sources} records with publisher, licence, retrieval date and each value used, with its locator`],
  ["Build script", "reads every value through sv(source_id, key); CI fails if the generated data drifts"],
  ["Reference data", `${D.factors.total} factors (${D.factors.indian} Indian), 3 product systems, ${D.scenarios.length} scenario templates, 10 benchmarks and corridors`],
  ["Engine and result", "each contribution keeps its factor components and their source IDs"],
  ["Drill-down", "headline, stage, exchange, factor component, then the source and its locator"],
];
flow.forEach(([h, b], i) => {
  const y = TOP + i * 1.04;
  card(s, X0, y, 5.8, 0.94);
  text(s, `${i + 1}`, { x: 0.8, y: y + 0.16, w: 0.4, h: 0.6, fontSize: 24, bold: true, fontFace: THEME.headFontFace, color: C.accent1 });
  text(s, h, { x: 1.3, y: y + 0.1, w: 4.95, h: 0.32, bold: true });
  text(s, b, { x: 1.3, y: y + 0.44, w: 4.95, h: 0.45, fontSize: SMALL, color: C.text2 });
});
shot(s, "02-inventory-drawer.png", 6.75, TOP, 5.98, "Inventory with the evidence drawer for an electricity exchange showing quantity, factor components, provenance, pedigree scores and sources");
text(s, "Exchange drawer: quantity with original units, factor components, contribution, adaptation method, pedigree scores and every source with its licence. Licensed documents are cited, never redistributed; exports carry metadata only.",
  { x: 6.75, y: 5.5, w: 5.98, h: 0.95, fontSize: SMALL, color: C.text2 });
s.addNotes("Traceability is enforced by construction. The build script can only read values from the register by key, so an unsourced number has nowhere to come from, and a regression test fails if the generated data changes without the register changing. In the workbench, any number opens a drawer that ends at the source record and the exact table or page.");

// ===================================================================== 8. Electricity
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Method" });
s.addText("CEA factors are corrected to delivered electricity before use", { placeholder: "title" });
card(s, X0, TOP, 6.3, 1.72, HEX.ink);
text(s, [{ text: "Delivered EF = generation CO₂ ÷ (1 − L)", options: { breakLine: true } }, { text: "+ CH₄ + N₂O + upstream fuel chain" }],
  { x: 0.85, y: 1.72, w: 5.9, h: 0.8, fontSize: 20, fontFace: THEME.headFontFace, color: C.background1, valign: "top" });
text(s, "L: T&D losses (17.7% all-India default). CH₄ and N₂O: IPCC 2006 coal ratios with AR6 GWPs. Upstream: +7.89% of direct CO₂ (AR5 Annex III), excluding stack gases, so nothing is counted twice.",
  { x: 0.85, y: 2.6, w: 5.9, h: 0.62, fontSize: NOTE, color: C.background2 });
const eRows = [["CEA edition", "tCO₂/MWh", "Role"], ["v22.0, FY 2025-26", "0.675", "Base case"], ["v21.0, FY 2024-25", "0.710", "Temporal sensitivity"], ["v20.0, FY 2023-24", "0.727", "Temporal sensitivity"],
  ["Conservative, FY 2024-25", "≈0.83", "Blocked until verified"], ["User low-carbon site", "user value", "Needs written evidence"]];
s.addTable(eRows.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0, align: j === 1 ? "right" : "left", color: i === 0 ? HEX.white : (i === 4 ? HEX.warn : HEX.ink), fill: { color: i === 0 ? HEX.ink2 : i % 2 ? HEX.white : HEX.paper } } }))), {
  x: X0, y: 3.5, w: 6.3, colW: [2.6, 1.3, 2.4], fontSize: BODY, fontFace: THEME.bodyFontFace, border: { type: "solid", pt: 0.5, color: HEX.rule }, rowH: 0.42, valign: "middle", margin: [0.03, 0.1, 0.03, 0.1], objectName: "cea-table" });
text(s, "1 tCO₂/MWh = 1 kgCO₂/kWh: a unit test fails if the factor is ever scaled by 1,000. The conservative value comes from a third-party tabulation, so it ships blocked.", { x: X0, y: 6.13, w: 6.3, h: 0.65, fontSize: SMALL, color: C.text2 });
const eScen = [["Generation side only", "SC-GENERATION-ONLY"], ["HV plant, 3.55% losses", "SC-HV-PLANT"], ["All-India T&D, CEA v22.0", "SC-DOMESTIC-CELLS"], ["CEA v21.0 (FY 2024-25)", "SC-CEA-V21"], ["CEA v20.0 (FY 2023-24)", "SC-CEA-V20"]];
s.addChart(pres.charts.BAR, [{ name: "kg CO₂e per kWh pack", labels: eScen.map((e) => e[0]), values: eScen.map((e) => scen[e[1]].total) }], {
  ...HBAR(), x: 7.2, y: 1.5, w: 5.53, h: 4.7, chartColors: [HEX.ip], dataLabelFormatCode: "0.0", valAxisMinVal: 0, valAxisMaxVal: 120, title: "Domestic-cell pack under each electricity choice (kg CO₂e/kWh)" });
const genGap = scen["SC-DOMESTIC-CELLS"].total - scen["SC-GENERATION-ONLY"].total, edGap = scen["SC-CEA-V20"].total - scen["SC-DOMESTIC-CELLS"].total;
text(s, `Correcting to delivered power adds ${genGap.toFixed(1)} kg CO₂e/kWh; an older CEA edition adds up to ${edGap.toFixed(1)} more.`, { x: 7.2, y: 6.28, w: 5.53, h: 0.5, fontSize: SMALL, color: C.text2 });
s.addNotes("The CEA number is generation-side and CO2-only, so we apply the correction rather than skip it: delivery losses, methane and nitrous oxide, and the fuel chain, each a separate component with its own source. The conservative edition from the abstract is listed but blocked until someone verifies it in the CEA workbook.");

// ===================================================================== 9. Scenarios
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Method" });
s.addText(`Made in India adds ${Math.round((scen["SC-DOMESTIC-CELLS"].total / base - 1) * 100)}–${Math.round((D.mii.total / base - 1) * 100)}% on today's supply;\nclean power and natural graphite cut ${Math.round(-(scen["SC-LOW-CARBON-SITE"].total / base - 1) * 100)}–${Math.round(-(scen["SC-NATURAL-GRAPHITE"].total / base - 1) * 100)}%`, { placeholder: "title" });
const order = ["SC-NATURAL-GRAPHITE", "SC-LOW-CARBON-SITE", "SC-RECYCLED-CONTENT-2031", "SC-RAIL-DOMESTIC", "SC-BASELINE", "SC-GENERATION-ONLY", "SC-HV-PLANT", "SC-DOMESTIC-CELLS", "SC-CEA-V21", "SC-CEA-V20", "SC-MADE-IN-INDIA"];
const shortName = { "SC-NATURAL-GRAPHITE": "Natural graphite anode", "SC-LOW-CARBON-SITE": "Domestic cells, low-carbon site*", "SC-RECYCLED-CONTENT-2031": "20% recycled Al and steel", "SC-RAIL-DOMESTIC": "Rail legs (road legs unresolved)",
  "SC-BASELINE": "Baseline: imported cells", "SC-GENERATION-ONLY": "Domestic, uncorrected CEA", "SC-HV-PLANT": "Domestic, HV plant", "SC-DOMESTIC-CELLS": "Domestic cells, CEA v22.0", "SC-CEA-V21": "Domestic, CEA v21.0", "SC-CEA-V20": "Domestic, CEA v20.0", "SC-MADE-IN-INDIA": "Made in India: cells, cathode, Al" };
s.addChart(pres.charts.BAR, [{ name: "kg CO₂e per kWh pack", labels: order.map((k) => shortName[k]), values: order.map((k) => scen[k].total) }], {
  ...HBAR(), x: 0.45, y: 1.5, w: 7.65, h: 5.3, chartColors: order.map((k) => (k === "SC-BASELINE" ? HEX.ink : k === "SC-MADE-IN-INDIA" ? HEX.ia : HEX.gp)), dataLabelFormatCode: "0.0", valAxisMinVal: 0, valAxisMaxVal: 140,
  title: "Core cradle-to-gate result by scenario (kg CO₂e per kWh pack)", barGapWidthPct: 35 });
const deltas = [
  [D.mii.total / base - 1, "Made in India: cells, cathode, aluminium", "Indian grid and coal-powered smelters (CCTS 18.1 kg CO₂e/kg Al): localise with clean power.", C.accent6],
  [scen["SC-DOMESTIC-CELLS"].total / base - 1, "Making cells in India on today's grid", "India's delivered grid factor is higher than China's published average.", C.accent6],
  [scen["SC-LOW-CARBON-SITE"].total / base - 1, "Domestic cells, low-carbon site supply*", "Illustrative 0.20 kg CO₂e/kWh supply; needs metered data.", C.accent1],
  [scen["SC-NATURAL-GRAPHITE"].total / base - 1, "Natural instead of synthetic graphite", "The anode route is as strong a lever as the grid.", C.accent1],
];
deltas.forEach(([d, h, b, col], i) => {
  const y = TOP + i * 1.18;
  text(s, pct(d), { x: 8.45, y, w: 1.55, h: 0.5, fontSize: 26, bold: true, fontFace: THEME.headFontFace, color: col });
  text(s, h, { x: 10.05, y: y + 0.02, w: 2.68, h: 0.5, bold: true });
  text(s, b, { x: 8.45, y: y + 0.56, w: 4.28, h: 0.5, fontSize: SMALL, color: C.text2 });
});
text(s, `*User assumption, labelled as such. Changes are against the baseline. The end-of-life scenario keeps the core total; its net ${fmt1(D.eol.net)} is reported beside it.`, { x: 8.45, y: 6.3, w: 4.28, h: 0.5, fontSize: 10, color: C.text2 });
s.addNotes(`Twelve scenarios, each a saved, versioned assumption set with an owner and a confidence level. The surprise is localisation: moving cell manufacture to India on today's delivered grid raises the result by ${(100 * (scen["SC-DOMESTIC-CELLS"].total / base - 1)).toFixed(1)} percent. Making the cathode material and aluminium in India too raises it by ${(100 * (D.mii.total / base - 1)).toFixed(1)} percent, because every Indian smelter runs on coal power. Clean site power or natural graphite each cut it by about 16 percent. So the PLI story needs clean power, and that is a conclusion a global-average LCA cannot give.`);

// ===================================================================== 10. Uncertainty
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Method" });
const lo = D.mc.p5 / D.mc.median - 1, hi = D.mc.p95 / D.mc.median - 1;
const pct0 = (v) => `${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v * 100))}%`;
s.addText(`Data uncertainty spans ${pct0(lo)} to ${pct0(hi)};\nscenario choice moves the result more`, { placeholder: "title" });
const edges = D.mc.hist.bin_edges, counts = D.mc.hist.counts;
const centers = counts.map((_, i) => (edges[i] + edges[i + 1]) / 2);
s.addChart(pres.charts.BAR, [{ name: "Runs", labels: centers.map((c, i) => (i % 6 === 0 ? c.toFixed(0) : "")), values: counts }], {
  ...AX(), x: 0.45, y: 1.5, w: 6.3, h: 3.95, barDir: "col", barGapWidthPct: 12, chartColors: [HEX.ink2], showValue: false, showLegend: false,
  title: `Distribution of the total, ${D.mc.runs.toLocaleString("en-IN")} runs (kg CO₂e/kWh)`, valAxisLabelFormatCode: "#,##0" });
[["Median", fmt1(D.mc.median)], ["5th percentile", fmt1(D.mc.p5)], ["95th percentile", fmt1(D.mc.p95)], ["Coefficient of variation", (D.mc.cv * 100).toFixed(1) + "%"]].forEach(([l, v], i) => {
  text(s, v, { x: X0 + i * 1.6, y: 5.6, w: 1.5, h: 0.5, fontSize: 24, bold: true, fontFace: THEME.headFontFace, valign: "bottom" });
  text(s, l, { x: X0 + i * 1.6, y: 6.15, w: 1.5, h: 0.5, fontSize: SMALL, color: C.text2 });
});
const drv = D.mc.drivers.slice(0, 5);
const drvName = { 0: "Cell production energy", 1: "LFP cathode material (factor)", 2: "Graphite anode quantity", 3: "Graphite: synthetic share", 4: "LFP cathode quantity" };
s.addChart(pres.charts.BAR, [{ name: "Spearman ρ", labels: drv.map((d, i) => drvName[i] || d[0]), values: drv.map((d) => d[1]) }], {
  ...HBAR(), x: 7.0, y: 1.5, w: 5.73, h: 3.55, chartColors: [HEX.ip], dataLabelFormatCode: "0.00", valAxisMinVal: 0, valAxisMaxVal: 1, title: "What drives it: rank correlation with the total" });
text(s, [
  { text: `Cell production energy explains ${(drv[0][2] * 100).toFixed(0)}% of the variance (ρ ${drv[0][1].toFixed(2)}).`, options: { bold: true, fontSize: BODY, breakLine: true } },
  { text: `Pedigree scores set each input's lognormal spread; ranges need written evidence, and inputs without evidence stay fixed and are listed. Each factor is sampled once per run and shared by every exchange that uses it. The scenario spread (${fmt1(Math.min(...D.scenarios.map((x) => x.total)))}–${fmt1(Math.max(...D.scenarios.map((x) => x.total)))}) is shown on its own chart.`, options: { fontSize: SMALL } },
], { x: 7.0, y: 5.15, w: 5.73, h: 1.65, color: C.text2, paraSpaceAfter: 4 });
s.addNotes("Within one scenario the 90 percent interval runs from about minus 7 to plus 8 percent of the median, and the same seed reproduces it exactly. The dominant driver is cell production energy, which is also the first thing a cell plant could measure. The spread between named scenarios is wider, and the workbench keeps the two kinds of uncertainty on separate charts.");

// ===================================================================== 11. Validation
pres.addSection({ title: "Evidence" });
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Evidence" });
s.addText("A published benchmark, reproduced component\nby component: the gap is explained, not tuned", { placeholder: "title" });
const cnt = D.validation.counts;
[["Pass", cnt.PASS, HEX.harit], ["Warn", cnt.WARN, HEX.warn], ["Fail", cnt.FAIL, HEX.fail]].forEach(([l, n, col], i) => {
  card(s, X0 + i * 1.35, TOP, 1.2, 1.25);
  text(s, String(n), { x: X0 + i * 1.35, y: TOP + 0.05, w: 1.2, h: 0.75, fontSize: 36, bold: true, fontFace: THEME.headFontFace, color: col, align: "center", valign: "bottom" });
  text(s, l, { x: X0 + i * 1.35, y: TOP + 0.83, w: 1.2, h: 0.35, align: "center", color: C.text2 });
});
text(s, "17 automated checks on every version and scenario", { x: X0, y: 3.05, w: 4.0, h: 0.5, bold: true });
text(s, "Units, quantities, mass balance, provenance, gaps, cut-off, grid direction, monotonicity, electricity accounting, GWP bases, synthetic share, sources and licences, corridors, reconciliation, EOL separation, benchmark and regression.",
  { x: X0, y: 3.6, w: 4.0, h: 1.2, fontSize: SMALL, color: C.text2 });
text(s, "The five warnings are findings to review: unresolved assembly energy, a design exclusion awaiting confirmation, mixed GWP bases in the literature, and the corridor and benchmark gaps.",
  { x: X0, y: 4.95, w: 4.0, h: 1.2 });
const bm = D.benchmark;
const compName = { anode_composite: "Anode composite", cathode_composite: "Cathode composite", cell_production: "Cell production energy", other_derived: "Other (derived)" };
const bRows = [["EES 2025 LFP cell (kg CO₂e/kWh)", "Published", "Reproduced", "Gap"]].concat(
  bm.components.map((c) => [compName[c.component] || c.component, c.benchmark.toFixed(1), c.ours.toFixed(2), pct(c.relative_gap), Math.abs(c.relative_gap) > 0.2]),
  [["Total", bm.benchmark_total.toFixed(1), bm.our_total.toFixed(2), pct(bm.relative_gap), false]]);
s.addTable(bRows.map((r, i) => r.slice(0, 4).map((c, j) => ({ text: c, options: { bold: i === 0 || i === bRows.length - 1, align: j === 0 ? "left" : "right",
  color: i === 0 ? HEX.white : (r[4] ? HEX.warn : HEX.ink), fill: { color: i === 0 ? HEX.ink2 : i % 2 ? HEX.white : HEX.paper } } }))), {
  x: 4.95, y: TOP, w: 7.78, colW: [3.58, 1.35, 1.5, 1.35], fontSize: BODY, fontFace: THEME.bodyFontFace, border: { type: "solid", pt: 0.5, color: HEX.rule }, rowH: 0.45, valign: "middle", margin: [0.03, 0.1, 0.03, 0.1], objectName: "benchmark-table" });
text(s, [
  { text: "Scope matched on chemistry, level, functional unit, geography and method, with the benchmark's German grid. Anode, cathode and the rest land within 1.2%; the gap is cell production energy, 37.5 kWh per kWh of cell here (Degen et al. 2023).", options: { breakLine: true } },
  { text: `For the same reason our LFP cell subtotal (${fmt1(D.baseline.cell)}) sits above both LFP corridors (54–69 and 31–71), while the NMC811 variant (${fmt1(D.nmc.cell)}) sits inside 59–115. Reported, never tuned.` },
], { x: 4.95, y: 4.5, w: 7.78, h: 2.3, paraSpaceAfter: 8 });
s.addNotes("Validation is where we refuse to cheat. We reproduce the EES 2025 cell with its own grid and graphite blend: the material components land within about one percent, and the whole gap sits in cell production energy. Our LFP result is above the literature corridors for the same reason, and the system reports that rather than nudging inputs.");

// ===================================================================== 12. Workbench: supply-chain network and study wizard
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Evidence" });
s.addText("The supply chain as a connected web, and a\nfive-step way to start a study", { placeholder: "title" });
const netW = 6.0;
const netH = shot(s, "17-supply-chain-network.png", X0, TOP, netW, `Supply-chain network for the baseline: cell inputs and China grid power feed the cell plant, a sea and a road leg carry the cells to the pack plant, and links widen toward the factory gate at ${fmt1(base)} kg CO2e`, 2568 / 1984);
text(s, `Every exchange adds its own CO₂e and each link is as wide as the CO₂e it carries, so the factory gate equals the ${fmt1(base)} total. Excluded and unresolved inputs are dashed ghosts, never zero. Particles flow toward the gate; the flow pauses on request.`,
  { x: X0, y: TOP + netH + 0.08, w: netW, h: 0.62, fontSize: NOTE, color: C.text2 });
const wizX = 6.95, wizW = 12.73 - 6.95;
const wizH = shot(s, "19-new-study-wizard.png", wizX, TOP, wizW, "New-study wizard on the starting-data step: a supplier CSV is checked before anything is created and shows Ready to import, 1 of 1 row valid");
text(s, "A new study in five steps", { x: wizX, y: TOP + wizH + 0.15, w: wizW, h: 0.38, fontSize: 16, bold: true, fontFace: THEME.headFontFace });
text(s, "What to assess, name and context, starting data, scenarios, review. A CSV or JSON file is checked the moment it is chosen and nothing is stored until the last step; the import dialog runs the same check and lists the first problems.",
  { x: wizX, y: TOP + wizH + 0.58, w: wizW, h: 1.0, fontSize: SMALL, color: C.text2 });
s.addNotes(`The workbench draws the supply chain as a connected network. Every exchange is a node that adds its own contribution, and links widen as CO2e builds up toward the factory gate, which equals the ${fmt1(base)} total. Hovering a node lights its whole path; clicking opens the evidence drawer; there is a table view and a pause button, and the animation stops for anyone who prefers reduced motion. Switch to domestic cells and the cell plant moves to Tamil Nadu and the sea leg disappears. Starting a study is now a five-step dialog, and any data file is checked before anything is stored.`);

// ===================================================================== 13. Cars (ADR-0014)
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Evidence" });
s.addText("Ten popular cars, cradle to grave: on today's\ngrid, the electricity decides who wins", { placeholder: "title" });
{
  const K = D.cars;
  const order = ["electric", "hybrid", "combustion"];
  const cv = [...K.vehicles].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.per_km.total - b.per_km.total);
  const labels = cv.map((v) => `${v.name} (${Math.round(v.per_km.total)})`);
  // Phase colours validated for colour-vision deficiency in the workbench (ADR-0014); the legend names each one.
  s.addChart(pres.charts.BAR, [
    { name: "Battery production", labels, values: cv.map((v) => v.per_km.battery) },
    { name: "Rest of production", labels, values: cv.map((v) => v.per_km.vehicle) },
    { name: "Driving: fuel or electricity", labels, values: cv.map((v) => v.per_km.use) },
    { name: "Maintenance", labels, values: cv.map((v) => v.per_km.maintenance) },
  ], { ...AX(), x: 0.45, y: TOP - 0.1, w: 7.45, h: 4.95, barDir: "bar", barGrouping: "stacked", catAxisOrientation: "maxMin", barGapWidthPct: 45,
    chartColors: ["13917D", "C79EF7", "1364B0", "51C6E0"], showLegend: true, legendPos: "b", legendFontSize: NOTE, legendFontFace: "+mn-lt", legendColor: HEX.ink,
    valAxisMinVal: 0, valAxisMaxVal: 350, valAxisMajorUnit: 50, valAxisLabelFormatCode: "0", showValue: false,
    title: `Lifetime g CO₂e per km over ${K.lifetime_km.toLocaleString("en-IN")} km, today's grid (total in brackets)` });
  const by = Object.fromEntries(K.vehicles.map((v) => [v.id, v]));
  const evs = K.vehicles.filter((v) => v.group === "electric");
  const others = K.vehicles.filter((v) => v.group !== "electric");
  const lowEv = [...evs].sort((a, b) => a.per_km.total - b.per_km.total)[0];
  const lowOther = [...others].sort((a, b) => a.per_km.total - b.per_km.total)[0];
  const diesel = others.find((v) => v.powertrain === "Diesel");
  const pay = K.pairs.filter((q) => q.other === diesel.id && q.breakeven_km !== null);
  const worstPay = Math.max(...pay.map((q) => q.breakeven_km));
  const bestPay = K.pairs.find((q) => q.ev === lowEv.id && q.other === diesel.id);
  const solar = evs.map((v) => v.solar);
  const hri = K.vehicles.map((v) => v.hri);
  const km = (v) => `${(Math.round(v / 1000) * 1000).toLocaleString("en-IN")} km`;
  const facts = [
    [`${Math.round(lowOther.per_km.total)} vs ${Math.round(lowEv.per_km.total)}`, `g/km: the ${lowOther.name} (${lowOther.powertrain.toLowerCase()}) against the lowest electric car, the ${lowEv.name}, on today's grid at ${K.grid.today.toFixed(2)} kg CO₂e per kWh.`],
    [km(bestPay.breakeven_km), `for the ${lowEv.name} to pay back its battery against the ${diesel.name} diesel; every electric car does so within ${km(worstPay)}.`],
    [`${Math.round(Math.min(...solar))}–${Math.round(Math.max(...solar))}`, `g/km for the five electric cars charged from rooftop solar, below every hybrid and combustion car.`],
    [`${Math.min(...hri).toFixed(1)}–${Math.max(...hri).toFixed(1)}`, "recyclability index out of 10 at end of life: steel, aluminium and the battery recovered well, plastics and glass mostly lost."],
  ];
  facts.forEach(([n, l], i) => {
    const y = TOP - 0.05 + i * 1.2;
    text(s, n, { x: 8.2, y, w: 4.53, h: 0.5, fontSize: 26, bold: true, fontFace: THEME.headFontFace, color: C.accent1, valign: "bottom" });
    text(s, l, { x: 8.2, y: y + 0.52, w: 4.53, h: 0.62, fontSize: SMALL, color: C.text2 });
  });
  text(s, `Screening estimates from public specifications, road tests and generic component templates, not verified results for these models. ${K.runs.toLocaleString("en-IN")} Monte Carlo runs; every input traces to the source register. Any other car can be added in the workbench from its published figures, checked before it is saved.`,
    { x: X0, y: 6.45, w: CW, h: 0.5, fontSize: NOTE, color: C.text2 });
  s.addNotes(`We ran the same life-cycle method on ten of India's most popular cars: five electric cars from five brands, the two best-selling strong hybrids, and the best-selling petrol, diesel and CNG cars, from making every component and the battery to driving 1.5 lakh kilometres and servicing. On today's grid, at ${K.grid.today.toFixed(2)} kilograms per kilowatt-hour at the plug, the ${lowOther.name} and the petrol Swift come out lowest; every electric car pays back its battery against the diesel SUV within ${km(worstPay)}. On rooftop solar every electric car is lowest by far. So the grid, not the car, decides the comparison. Each car also opens as a component network, and gets a recyclability index out of ten. Any other car can be added in a few minutes: you enter its published figures with their sources, the workbench checks them and shows where the car lands, and the ten curated results do not move. These are screening estimates, and the workbench says so.`);
}

// ===================================================================== 14. Drill-down and export
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Evidence" });
s.addText("From headline to source page in four clicks, and\nout as a package that reproduces the total", { placeholder: "title" });
const cellStage = D.baseline.stages.find((x) => x[0] === "CELL_COMPONENT_MANUFACTURE")[1];
const chain = [["Headline", `${fmt1(base)} kg CO₂e/kWh`], ["Stage", `Cell and component manufacture, ${fmt1(cellStage)}`], ["Exchange X13", `China-grid electricity for cells, ${fmt1(D.baseline.top[0][2])}`],
  ["Factor components", "Delivered CO₂, CH₄, N₂O and the upstream fuel chain"], ["Sources", "MEE 2022 grid factor, Degen et al. 2023, IPCC, with locators"]];
chain.forEach(([h, b], i) => {
  const x = X0 + i * 2.47;
  card(s, x, TOP, 2.25, 1.5, i === 0 ? HEX.ink : HEX.paper);
  text(s, h, { x: x + 0.15, y: TOP + 0.13, w: 1.95, h: 0.35, bold: true, color: i === 0 ? C.background1 : C.text1 });
  text(s, b, { x: x + 0.15, y: TOP + 0.52, w: 1.95, h: 0.9, fontSize: SMALL, color: i === 0 ? C.background2 : C.text2 });
  if (i < 4) arrow(s, x + 2.28, TOP + 0.69);
});
const exps = [["PDF report", "Result, boundary, contributions, provenance, uncertainty, validation, assumptions, exclusions, licences, limitations"],
  ["HTML report", "The same report as one self-contained page with charts"], ["Excel workbook", "One sheet each for inventory, contributions, provenance, parameters, scenario, sources, Monte Carlo, validation"],
  ["CSV bundle and JSON package", "Machine-readable snapshot that matches what the screen shows"], ["Reproducible ZIP", "All of the above plus reproduce.py: python reproduce.py package.json prints MATCH"]];
exps.forEach(([h, b], i) => {
  const y = 3.45 + i * 0.66;
  text(s, h, { x: X0, y, w: 2.95, h: 0.55, bold: true });
  text(s, b, { x: 3.6, y: y + 0.02, w: 4.35, h: 0.6, fontSize: SMALL, color: C.text2 });
});
shot(s, "13-methodology-export.png", 8.2, 3.45, 4.53, "Methodology and export page with the boundary diagram and the six export formats");
text(s, "Methodology and export page: boundary, exclusions, licences and the six export formats.", { x: 8.2, y: 6.35, w: 4.53, h: 0.45, fontSize: NOTE, color: C.text2 });
s.addNotes("Any reviewer can walk from the headline to the source in four clicks. Every export is built from the saved snapshot, so the files match the screen. The reproducible package includes a dependency-free Python script that rebuilds the total from the exported inputs and confirms it matches.");

// ===================================================================== 15. Architecture
pres.addSection({ title: "Engineering" });
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Engineering" });
s.addText("A modular monolith: the science does\nnot know a web app exists", { placeholder: "title" });
const layers = [
  ["Workbench (apps/web)", "React 19 and TypeScript built with esbuild; a shared design system of domain-neutral components and SVG charts; nine feature modules, a supply-chain network and the cars comparison; a typed API client; the URL holds all view state.", HEX.ip],
  ["API (services/api)", "Starlette and Pydantic; 49 documented endpoints (OpenAPI 3.1); SQLite with copy-on-write versions and triggers that forbid editing saved versions, runs or uploads.", HEX.ia],
  ["Domain (lca_core)", "Strict models; units; provenance and pedigree; electricity model and scenario resolver; Σ A × EF engine behind an adapter; Monte Carlo; validation; importer; reports; the vehicle model.", HEX.harit],
];
layers.forEach(([h, b, col], i) => {
  const y = TOP + i * 1.58;
  card(s, X0, y, 8.1, 1.45);
  chip(s, 0.8, y + 0.2, String(i + 1), col, 0.4);
  text(s, h, { x: 1.35, y: y + 0.15, w: 7.1, h: 0.4, fontSize: 16, bold: true, fontFace: THEME.headFontFace });
  text(s, b, { x: 1.35, y: y + 0.58, w: 7.15, h: 0.8, color: C.text2 });
});
text(s, "Dependencies point inward: UI, typed client, API, domain. The engine imports no web, storage or provider code.", { x: X0, y: 6.35, w: 8.1, h: 0.45 });
card(s, 9.0, TOP, 3.73, 4.61, HEX.white, HEX.rule);
text(s, "Contracts and records", { x: 9.2, y: 1.75, w: 3.35, h: 0.4, fontSize: 16, bold: true, fontFace: THEME.headFontFace });
text(s, [
  { text: "25 JSON Schemas checked against live API responses", options: { bullet: true, breakLine: true } },
  { text: "OpenAPI 3.1 at /api/v1/openapi.json", options: { bullet: true, breakLine: true } },
  { text: "Runs keyed by input hash: same inputs, same snapshot", options: { bullet: true, breakLine: true } },
  { text: "Append-only audit log and version diff for every study", options: { bullet: true, breakLine: true } },
  { text: "16 architecture decision records", options: { bullet: true, breakLine: true } },
  { text: "Work orders that let another team or AI agent continue a module", options: { bullet: true, breakLine: true } },
  { text: "Generated data dictionary and source register", options: { bullet: true } },
], { x: 9.2, y: 2.25, w: 3.38, h: 3.85, color: C.text2, paraSpaceAfter: 9 });
s.addNotes("We built a modular monolith on purpose. The domain package is pure Python and fully unit-tested; the API orchestrates and persists; the workbench talks only to the versioned API. Contracts, decision records and work orders mean a new team member, or another AI agent, can pick up any module without our chat history.");

// ===================================================================== 16. Quality and delivery
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Engineering" });
s.addText(`${TESTS.total} automated tests, one container\nand a tag-driven release`, { placeholder: "title" });
[[String(TESTS.python), "Python tests: domain, API, contracts, regression, security, speed, network, cars"], [String(TESTS.browser), "browser tests in Chrome: journeys A–E, network, wizard, cars, accessibility, 3 screen sizes"], [String(TESTS.web), "front-end unit tests, including network layout and the cars helpers, plus strict type-checking"]].forEach(([n, l], i) => {
  const x = X0 + i * 4.1;
  card(s, x, TOP, 3.93, 1.45);
  text(s, n, { x: x + 0.25, y: TOP + 0.08, w: 1.4, h: 0.72, fontSize: 40, bold: true, fontFace: THEME.headFontFace, color: C.accent1, valign: "bottom" });
  text(s, l, { x: x + 0.25, y: TOP + 0.84, w: 3.5, h: 0.55, fontSize: SMALL, color: C.text2 });
});
const inv = [
  ["Units", "tCO₂/MWh and kgCO₂/kWh convert exactly; mismatched dimensions fail"],
  ["Direction", "a lower grid factor never raises electricity GHG, and a higher one never lowers it"],
  ["Boundary", "use, maintenance and end of life never enter the core total; credits never reduce it"],
  ["Honesty", "missing values are never zero; every car value walks back to a register key"],
  ["Reproducibility", "same seed and inputs give identical Monte Carlo output; exports match the snapshot"],
  ["Regression", `golden totals and both provenance lenses for 3 product systems × ${D.scenarios.length} scenarios plus Monte Carlo; no data drift`],
];
inv.forEach(([h, b], i) => {
  const x = X0 + (i % 2) * 6.15, y = 3.2 + Math.floor(i / 2) * 0.5;
  text(s, h, { x, y, w: 1.75, h: 0.45, bold: true, fontSize: SMALL });
  text(s, b, { x: x + 1.8, y, w: 4.2, h: 0.45, fontSize: SMALL, color: C.text2 });
});
const dep = [
  ["Container", "Docker or Podman; non-root Python 3.13 image with a health check and a /data volume"],
  ["GitHub Actions", "CI runs every suite; a version tag publishes to GHCR with an image archive and checksums"],
  ["Vercel", "Static workbench plus the same ASGI app as a Python function"],
  ["Netlify", "Static workbench with /api/* proxied to any running API"],
];
dep.forEach(([h, b], i) => {
  const x = X0 + i * 3.08;
  card(s, x, 4.85, 2.89, 1.35);
  text(s, h, { x: x + 0.2, y: 4.97, w: 2.5, h: 0.38, fontSize: 16, bold: true, fontFace: THEME.headFontFace });
  text(s, b, { x: x + 0.2, y: 5.37, w: 2.55, h: 0.78, fontSize: SMALL, color: C.text2 });
});
text(s, "Security: a content-security policy with no inline scripts or CDNs, a 2 MiB upload limit, read-only and token modes, and a test that fails on a committed credential. Accessibility: contrast tested in both themes, labelled controls and charts, a table behind every chart, and animation that pauses.",
  { x: X0, y: 6.3, w: CW, h: 0.6, fontSize: NOTE, color: C.text2 });
s.addNotes("Every mandatory scientific test in the brief is automated, and the browser suite completes the five user journeys and the cars comparison. The same application runs as a container, on Vercel, or as a Netlify site in front of an API; tagging a version builds, smoke-tests and publishes the image with an archive that loads in Docker or Podman.");

// ===================================================================== 17. Limitations
pres.addSection({ title: "Honesty and next steps" });
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Honesty and next steps" });
s.addText("What this result is not, stated before anyone asks", { placeholder: "title" });
const lim = [
  ["Not Indian primary data", `${p1(prov.GLOBAL_PROXY)} of the baseline rests on global proxies because its cells are made in China; made in India, ${p1(provMii.GLOBAL_PROXY)} stays global (graphite, copper foil, electrolyte, separator). The framework is blended and says so on every screen and export.`],
  ["One input unresolved", "Pack-assembly electricity (X20) has no traceable open value for e-2W/3W packs. It is excluded and flagged, never counted as zero."],
  ["Powertrain is a schema demo", "The e-2W powertrain study is synthetic and labelled: it exercises the functional unit, per-kg reporting and comparison rules, nothing more."],
  ["Above literature corridors", "Cell production energy (37.5 kWh per kWh, all modelled as electricity) on coal-heavy grids explains it. We did not tune it away."],
  ["Open data, not ecoinvent", "No licensed database was used; every factor comes from public or published sources, as the brief allows. A Brightway adapter slot is ready."],
  ["Secondary sources remain", "The China grid factor is used as published, and one corridor is a secondary compilation. Both are flagged for verification."],
];
lim.forEach(([h, b], i) => {
  const x = X0 + (i % 3) * 4.1, y = TOP + Math.floor(i / 3) * 2.45;
  card(s, x, y, 3.93, 2.2);
  text(s, h, { x: x + 0.2, y: y + 0.2, w: 3.5, h: 0.42, fontSize: 16, bold: true, fontFace: THEME.headFontFace });
  text(s, b, { x: x + 0.2, y: y + 0.72, w: 3.5, h: 1.38, color: C.text2 });
});
s.addNotes("We would rather list our limitations than have them discovered. None of them is hidden in the product: each one is a warning, a label or a validation finding that a reviewer sees on screen and in the exports.");

// ===================================================================== 18. Roadmap
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Honesty and next steps" });
const top3Share = D.baseline.top.slice(0, 3).reduce((a, t) => a + t[2], 0) / base;
s.addText(`The three largest inputs make up ${(top3Share * 100).toFixed(0)}% of the\nresult, and all three are global proxies`, { placeholder: "title" });
const exName = { X13: "X13 Cell-plant electricity (China)", X01: "X01 Graphite anode material", X06: "X06 LFP cathode material", X12: "X12 Aluminium cell housing", X10: "X10 Electrolyte", X05: "X05 Copper foil" };
const top6 = D.baseline.top.slice(0, 6);
s.addChart(pres.charts.BAR, [{ name: "kg CO₂e per kWh pack", labels: top6.map((t) => exName[t[0]] || `${t[0]} ${t[1]}`), values: top6.map((t) => t[2]) }], {
  ...HBAR(), x: 0.45, y: 1.5, w: 6.4, h: 4.3, chartColors: top6.map((_, i) => (i < 3 ? HEX.ink2 : HEX.gp)), dataLabelFormatCode: "0.0", valAxisMinVal: 0, valAxisMaxVal: 25,
  title: "Largest contributions in the baseline (kg CO₂e/kWh)" });
text(s, "Supplier-metered cell-plant energy, graphite footprints from Indian anode makers and an Indian cathode plant's own data would replace them, and an Indian pack teardown would make the first exchanges Indian Primary.", { x: X0, y: 5.95, w: 6.2, h: 0.8 });
const steps = [
  ["Replace the top proxies", "Cell-plant energy, graphite and cathode data and a pack teardown through ICAT and industry partners; each is a register entry, not a code change."],
  ["Close the gaps", "Metered pack-assembly energy (X20), a sourced motor and controller bill of materials, an Indian rail freight factor."],
  ["Deepen the method", "A Brightway or openLCA adapter with licensed background data, and more impact categories."],
  ["Widen the scope", "Cars from screening to study (teardown masses, maker-specific assembly, battery replacement), 4W packs by kWh scaling, more chemistries."],
];
steps.forEach(([h, b], i) => {
  const y = TOP + i * 1.28;
  chip(s, 7.25, y + 0.04, String(i + 1), HEX.harit, 0.4);
  text(s, h, { x: 7.8, y, w: 4.93, h: 0.38, fontSize: 16, bold: true, fontFace: THEME.headFontFace });
  text(s, b, { x: 7.8, y: y + 0.42, w: 4.93, h: 0.75, color: C.text2 });
});
s.addNotes(`The provenance view doubles as a data acquisition plan. The three largest contributions are all global proxies, and together they are ${(top3Share * 100).toFixed(0)} percent of the result. We already added the Indian data that exists in the open: the CCTS smelter intensities, the Ministry of Steel average, Jindal Stainless and an India-specific cathode study. The rest needs partners, not new software: each new dataset is a register entry and a factor update, and the shares update themselves.`);

// ===================================================================== 19. Criteria
s = pres.addSlide({ masterName: "HV_CONTENT", sectionTitle: "Honesty and next steps" });
s.addText("How the build maps to the Round 2 judging criteria", { placeholder: "title" });
const crit = [["Criterion", "Weight", "Where it shows in the build"],
  ["Technical robustness", "25%", `Σ A × EF engine with component-level contributions; 17 validation checks; a benchmark reproduced component by component; ${TESTS.total} tests; a reproducible export`],
  ["Data quality and integration", "20%", `${D.register_sources}-source register with locators and licences; provenance class and pedigree on every input; an importer that rejects rows without a source or class`],
  ["Relevance and usability", "20%", "India-specific electricity correction, cell origin and BWMR end of life; a nine-section workbench with an animated supply-chain network, a guided study wizard, ten popular cars compared cradle to grave with a recyclability index, drill-down to sources and six export formats"],
  ["Innovation", "15%", "Contribution-weighted provenance shares at factor-component level; pedigree-driven Monte Carlo; data uncertainty kept apart from scenario spread"],
  ["Scalability", "10%", "New data is a register entry, not code; versioned contracts; a calculation adapter for Brightway; container and serverless deployment"],
  ["Presentation", "10%", "This deck, methodology and implementation documents, 16 decision records, a generated data dictionary and source register, 30 screenshots"]];
s.addTable(crit.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0 || j === 0, align: j === 1 ? "center" : "left", color: i === 0 ? HEX.white : (j === 1 ? HEX.harit : HEX.ink), fill: { color: i === 0 ? HEX.ink2 : i % 2 ? HEX.white : HEX.paper } } }))), {
  x: X0, y: TOP, w: CW, colW: [2.9, 1.0, 8.23], fontSize: BODY, fontFace: THEME.bodyFontFace, border: { type: "solid", pt: 0.5, color: HEX.rule }, rowH: [0.42, 0.62, 0.62, 0.62, 0.62, 0.62, 0.62], valign: "middle", margin: [0.03, 0.1, 0.03, 0.1], objectName: "criteria-table" });
text(s, "Changes from the Round 1 plan, each recorded as a decision: a React workbench instead of Streamlit or Dash (ADR-0006), and an in-house engine behind an adapter instead of openLCA or Brightway, because no licensed database was used (ADR-0004, ADR-0005).",
  { x: X0, y: 6.0, w: CW, h: 0.8, color: C.text2 });
s.addNotes("The finale criteria from the brief, and where each one is answered in the build. We also changed two tools from the round-one plan, and both changes are recorded with their reasons.");

// ===================================================================== 20. Close
s = pres.addSlide({ masterName: "HV_TITLE", sectionTitle: "Honesty and next steps" });
s.addText("Challenge any number", { placeholder: "title" });
s.addText("Trace it to its source, see how it was adapted for India, rerun it, and see how uncertainty changes the conclusion.", { placeholder: "body" });
text(s, [
  { text: "Thank you", options: { bold: true, fontSize: 20, breakLine: true } },
  { text: "Atharv Kshatriya (team leader), Atharva Sharma, Pritesh Beladiya, Jeet Gondaliya, Chinmay Tupkari", options: { breakLine: true } },
  { text: "Indian Institute of Information Technology Nagpur | bt25ece013@iiitn.ac.in", options: { breakLine: true } },
  { text: "github.com/chinmay-yo/HaritVahan" },
], { x: 0.8, y: 5.1, w: 9.5, h: 1.25, color: C.background2, lineSpacingMultiple: 1.1 });
text(s, "Disclosure: code, tests, documents and this deck were produced with Claude (Anthropic), an AI assistant. Results come only from the deterministic engine, and every input has a source locator. Software and dataset licences are listed in the repository.",
  { x: 0.8, y: 6.45, w: 11.9, h: 0.5, fontSize: NOTE, color: C.background2 });
battery(s, "close");
s.addNotes("Our guiding principle, from the brief: trustworthy evidence first, analytical correctness second, visual polish third, breadth last. Thank you. We are happy to open any number on the workbench live.");

// pptxgenjs cannot write theme colours, so scheme colours would fall back to Office's stock palette. Rewrite the colour
// scheme (and the theme and font-scheme names) in every theme part after writing. jszip ships with pptxgenjs.
async function applyThemeColours(file, theme) {
  const JSZip = require("jszip");
  const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const order = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  for (const k of order) if (!/^[0-9A-F]{6}$/i.test(theme.colors[k] || "")) throw new Error(`theme colour ${k} must be 6-digit hex`);
  const scheme = `<a:clrScheme name="${esc(theme.name)}">` + order.map((k) => `<a:${k}><a:srgbClr val="${theme.colors[k].toUpperCase()}"/></a:${k}>`).join("") + "</a:clrScheme>";
  const src = await JSZip.loadAsync(fs.readFileSync(file));
  const out = new JSZip();
  let themed = 0;
  for (const name of Object.keys(src.files)) {
    const entry = src.files[name];
    if (entry.dir) continue; // file entries only: folder entries upset some cloud viewers
    if (/^ppt\/theme\/theme\d+\.xml$/.test(name)) {
      let xml = await entry.async("string");
      if (!/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/.test(xml)) throw new Error(`no colour scheme in ${name}`);
      xml = xml.replace(/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/, scheme)
        .replace(/(<a:theme\b[^>]*\bname=")[^"]*(")/, `$1${esc(theme.name)}$2`)
        .replace(/(<a:fontScheme\b[^>]*\bname=")[^"]*(")/, `$1${esc(theme.name)}$2`);
      out.file(name, xml, { createFolders: false, date: entry.date });
      themed += 1;
    } else {
      out.file(name, await entry.async("nodebuffer"), { createFolders: false, date: entry.date });
    }
  }
  if (themed === 0) throw new Error("no theme part found");
  const buf = await out.generateAsync({ type: "nodebuffer", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  fs.writeFileSync(file, buf);
  return themed;
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  const n = await applyThemeColours(OUT, THEME);
  console.log("wrote", OUT, `(theme applied to ${n} part${n === 1 ? "" : "s"})`);
})();
