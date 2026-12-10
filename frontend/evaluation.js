const criteria = ["thematic_coverage", "factual_consistency", "response_specificity", "contradictions", "missing_themes"];
function readableScores(scores) {
  return Object.entries(scores || {}).map(([key,value])=>`${title(key)}: ${value}/4`).join("; ") || "No rubric scores recorded";
}
const title = (value) => value.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());

export async function initEvaluation({state, callApi, el, signal, requireActiveStudy, populateSelect}) {
  if (requireActiveStudy("evaluation-list", "Select a study to evaluate its interview evidence.")) return;
  const output = document.getElementById("evaluation-output");
  const list = document.getElementById("evaluation-list");
  let selectedId = "", selectedRef = null, current = null;
  const urlId = new URLSearchParams(location.search).get("id");
  const studyPath = `/api/studies/${encodeURIComponent(state.activeStudyId)}`;
  function message(text, error = false) { output.textContent = text; output.classList.toggle("evaluation-warning", error); }
  async function perform(action, button) {
    if (button) button.disabled = true;
    try { await action(); } catch (error) { message(error.message, true); }
    finally { if (button) button.disabled = false; }
  }
  function bindForm(id, action) {
    document.getElementById(id)?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      perform(() => action(new FormData(form), form), form.querySelector('[type="submit"]'));
    }, {signal});
  }
  function evidenceRequired() {
    if (!selectedRef) throw new Error("Select an excerpt in a source before recording evidence.");
    return {...selectedRef};
  }
  const post = (path, body) => callApi(path, {method:"POST", body: JSON.stringify(body)});
  const eventPath = (kind) => `/api/evaluations/${selectedId}/${kind}`;
  async function refresh(preferred = selectedId || urlId) {
    const records = await callApi(`${studyPath}/evaluations`);
    list.replaceChildren();
    if (!records.length) list.appendChild(el("p", {text:"No evaluation yet. Save a comparison or load the synthetic example to begin."}));
    records.forEach((record) => {
      const button = el("button", {className:"button button--secondary", text:`Open evaluation ${record.id.slice(0,8)}`, attrs:{type:"button"}});
      button.addEventListener("click", () => perform(() => open(record.id)), {signal});
      list.appendChild(button);
    });
    const record = records.find((r) => r.id === preferred) || records.at(-1);
    if (record) await open(record.id);
  }
  function showReference(parent, ref) {
    parent.appendChild(el("blockquote", {text:ref.quote}));
    const button = el("button", {className:"text-link", text:`Locate ${ref.source_id} · ${ref.start}–${ref.end}`, attrs:{type:"button"}});
    button.addEventListener("click", () => {
      selectedRef = {...ref};
      document.getElementById("evaluation-selected").value = ref.quote;
      const source = document.getElementById(`source-${ref.source_id}`);
      source?.scrollIntoView({block:"center",behavior:"smooth"});
      source?.focus();
    }, {signal});
    parent.appendChild(button);
  }
  async function open(id) {
    if (selectedId !== id) { selectedRef = null; document.getElementById("evaluation-selected").value = ""; }
    selectedId = id;
    current = await callApi(`/api/evaluations/${id}`);
    document.getElementById("evaluation-detail").hidden = false;
    document.getElementById("evaluation-report").href = `/report?id=${id}`;
    const assessment = document.getElementById("evaluation-assessment");
    assessment.replaceChildren();
    const coverage = current.automated_assessment.criteria.thematic_coverage;
    assessment.appendChild(el("p", {text:coverage.ratio === null ? "Thematic coverage is unassessed: no reference themes matched the configured terms." : `${coverage.matched_reference_themes}/${coverage.reference_themes} reference themes matched AI answer text (${Math.round(100*coverage.ratio)}%). This is a literal coverage aid.`}));
    current.automated_assessment.themes.forEach((theme) => {
      const block = el("details");
      block.appendChild(el("summary", {text:`${theme.theme}${theme.missing_from_ai ? " — missing from AI by literal terms" : ""}`}));
      [...theme.reference_evidence, ...theme.ai_evidence].forEach((ref) => showReference(block, ref));
      assessment.appendChild(block);
    });
    const flags = current.automated_assessment.flags;
    assessment.appendChild(el("p", {text:`${flags.length} quality flag(s), ${current.validation_warnings.length} invalid suggested excerpt(s). Facts, citations and contradictions require human verification regardless of flag count.`}));
    if (flags.length || current.validation_warnings.length) assessment.appendChild(el("pre", {className:"evaluation-pre", text:JSON.stringify([...flags, ...current.validation_warnings],null,2)}));
    const sourceGrid = document.getElementById("evaluation-sources");
    sourceGrid.replaceChildren();
    current.sources.forEach((source) => {
      const panel = el("article");
      panel.appendChild(el("h3", {text:`${source.kind === "ai" ? "AI-generated material" : "Reference material"} · ${source.permissions.material_kind}`}));
      panel.appendChild(el("p", {className:"muted-copy", text:`${source.label} · SHA-256 ${source.sha256.slice(0,12)}`}));
      const text = el("pre", {className:"evaluation-source", text:source.content, attrs:{id:`source-${source.source_id}`, tabindex:"0", "aria-label":source.label}});
      function capture() {
        const selection = window.getSelection();
        if (!selection?.rangeCount || selection.isCollapsed) return;
        const range = selection.getRangeAt(0);
        if (!text.contains(range.startContainer) || !text.contains(range.endContainer)) return;
        const prefix = document.createRange();
        prefix.selectNodeContents(text);
        prefix.setEnd(range.startContainer, range.startOffset);
        // API offsets count Unicode code points; browser ranges count UTF-16 units.
        const start = Array.from(prefix.toString()).length;
        const quote = range.toString();
        selectedRef = {source_id:source.source_id,start,end:start+Array.from(quote).length,quote};
        document.getElementById("evaluation-selected").value = quote;
      }
      text.addEventListener("mouseup", capture, {signal});
      text.addEventListener("keyup", capture, {signal});
      text.addEventListener("touchend", capture, {signal});
      panel.appendChild(text); sourceGrid.appendChild(panel);
    });
    renderCodes();
    const history = document.getElementById("evaluation-history"); history.replaceChildren();
    history.appendChild(el("p", {className: current.disagreements.length ? "evaluation-warning" : "muted-copy", text:`${current.disagreements.length} disagreement(s) across independent reviewers. No consensus has been imposed.`}));
    [...current.annotations.map((a) => ({...a,decision:"annotation"})), ...current.reviews].forEach((event) => {
      const block = el("article");
      block.appendChild(el("strong", {text:`${event.reviewer_user_id} · ${event.decision} · ${new Date(event.created_at).toLocaleString()}`}));
      block.appendChild(el("p", {text:event.note}));
      if (Object.keys(event.scores || {}).length) block.appendChild(el("p", {text:readableScores(event.scores)}));
      if (event.modified_code) block.appendChild(el("p", {text:`Modified: ${event.modified_code.first_order_concept} → ${event.modified_code.second_order_theme} → ${event.modified_code.aggregate_dimension}`}));
      const refs = Array.isArray(event.evidence) ? event.evidence : [event.evidence];
      [...refs, ...(event.modified_code?.evidence || [])].filter(Boolean).forEach((ref) => showReference(block, ref));
      history.appendChild(block);
    });
    message(`Evaluation ${id.slice(0,8)} opened. Automated assessments and human judgments are stored separately.`);
  }
  function renderCodes() {
    const container = document.getElementById("evaluation-codes"); container.replaceChildren();
    if (!current.codes.length) container.appendChild(el("p", {text:"No codes yet. Select a source excerpt to create a first-order concept, theme and dimension, or use authorized external comparison/Gioia suggestions."}));
    current.codes.forEach((code) => {
      const card = el("article", {className:"resource-card"});
      const own = current.current_reviews.find((r) => r.target_code_id === code.id && r.reviewer_user_id === state.auth.user.id);
      const reviewers = current.current_reviews.filter((r)=>r.target_code_id===code.id);
      card.appendChild(el("h3", {text:`${code.first_order_concept} · ${code.origin === "ai_suggested" ? "AI-suggested" : "Human-authored"}`}));
      card.appendChild(el("p",{className:"muted-copy",text:reviewers.length ? `${reviewers.length} independent review(s)${own ? ` · My decision: ${title(own.decision)}` : ""}` : "Awaiting human review"}));
      card.appendChild(el("p", {text:`${code.second_order_theme} → ${code.aggregate_dimension}`}));
      code.evidence.forEach((ref) => showReference(card, ref));
      const form = el("form", {className:"stack-form"});
      const decisionLabel = el("label", {text:"My decision"});
      const decision = el("select", {attrs:{name:"decision"}});
      ["accept","modify","reject"].forEach((choice) => decision.appendChild(el("option",{text:title(choice),attrs:{value:choice}})));
      decisionLabel.appendChild(decision); form.appendChild(decisionLabel);
      ["first_order_concept", "second_order_theme", "aggregate_dimension"].forEach((key) => {
        const label = el("label", {text:`${title(key)} (for modify)`});
        const input = el("input", {attrs:{name:key,value:own?.modified_code?.[key] || code[key],required:true,maxlength:300}});
        label.appendChild(input); form.appendChild(label);
      });
      const noteLabel = el("label", {text:"Reason for this decision"});
      noteLabel.appendChild(el("textarea", {attrs:{name:"note",required:true,rows:2,maxlength:5000}})); form.appendChild(noteLabel);
      const submit = el("button", {className:"button button--secondary",text:"Save my decision",attrs:{type:"submit"}}); form.appendChild(submit);
      if (own) { decision.value = own.decision; form.querySelector('[name="note"]').value = own.note; }
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        perform(async () => {
          const data = Object.fromEntries(new FormData(form));
          const modified = data.decision === "modify" ? {first_order_concept:data.first_order_concept,second_order_theme:data.second_order_theme,aggregate_dimension:data.aggregate_dimension,evidence:code.evidence} : null;
          await post(eventPath("reviews"), {target_code_id:code.id,decision:data.decision,modified_code:modified,note:data.note});
          await open(selectedId);
        }, submit);
      }, {signal});
      card.appendChild(form); container.appendChild(card);
    });
  }
  const rubric = document.getElementById("evaluation-rubric"); rubric.replaceChildren();
  criteria.forEach((key) => {
    const label = el("label",{className:"evaluation-rubric-row",text:title(key)});
    const select = el("select",{attrs:{name:key}});
    select.appendChild(el("option",{text:"Unassessed",attrs:{value:""}}));
    for (let value=0;value<=4;value++) select.appendChild(el("option",{text:String(value),attrs:{value:String(value)}}));
    label.appendChild(select); rubric.appendChild(label);
  });
  bindForm("evaluation-create", async (form) => {
    const themes = String(form.get("themes") || "").split("\n").filter((line)=>line.trim()).map((line) => {
      const index = line.indexOf(":");
      if (index < 1) throw new Error("Write each criterion as Theme: term, term.");
      return {name:line.slice(0,index).trim(), terms:line.slice(index+1).split(",").map((term)=>term.trim()).filter(Boolean)};
    });
    const result = await post(`${studyPath}/evaluations`, {comparison_id:form.get("comparison_id"),themes});
    await refresh(result.id);
  });
  bindForm("evaluation-annotation", async (form) => {
    await post(eventPath("annotations"), {evidence:evidenceRequired(),note:form.get("note")});
    await open(selectedId);
  });
  bindForm("evaluation-code", async (form) => {
    await post(eventPath("codes"), {...Object.fromEntries(form),evidence:[evidenceRequired()]});
    await open(selectedId);
  });
  bindForm("evaluation-judgment", async (form) => {
    const scores = Object.fromEntries(criteria.filter((key)=>form.get(key)!=="").map((key)=>[key,Number(form.get(key))]));
    await post(eventPath("reviews"), {decision:"judgment",scores,note:form.get("note"),evidence:[evidenceRequired()]});
    await open(selectedId);
  });
  bindForm("evaluation-import", async (form) => {
    await callApi(`${studyPath}/datasets/import`, {method:"POST",body:form});
    message("Dataset imported. Pair a reference and AI interview in Comparison, then return here.");
  });
  bindForm("evaluation-invite", async (form) => {
    const result = await post(`${studyPath}/reviewers`, {reviewer_user_id:form.get("reviewer_user_id")});
    renderReviewers(result.reviewer_user_ids);
    message("Reviewer access granted. Share the evaluation URL with that researcher.");
  });
  function renderReviewers(ids) {
    const container = document.getElementById("evaluation-reviewers"); container.replaceChildren();
    ids.forEach((id) => {
      const row = el("p",{text:id+" "});
      const button = el("button",{className:"text-link",text:"Revoke access",attrs:{type:"button"}});
      button.addEventListener("click",()=>perform(async()=>{
        const result = await callApi(`${studyPath}/reviewers/${encodeURIComponent(id)}`,{method:"DELETE"});
        renderReviewers(result.reviewer_user_ids); message("Reviewer access revoked; prior judgments are retained.");
      },button),{signal}); row.appendChild(button); container.appendChild(row);
    });
  }
  renderReviewers(state.studies.find((s)=>s.id===state.activeStudyId)?.reviewer_user_ids || []);
  document.getElementById("evaluation-demo").addEventListener("click",(event)=>perform(async()=>{
    const result = await post(`${studyPath}/datasets/demo`, {});
    let evaluation;
    for (const ai of result.interviews.filter((i)=>i.kind==="ai")) {
      const comparison = await post("/api/comparisons",{transcript_id:result.interviews.find((i)=>i.kind==="reference").id,simulation_id:ai.id,study_id:state.activeStudyId,assessment_mode:"local"});
      evaluation = await post(`${studyPath}/evaluations`,{comparison_id:comparison.id,themes:[{name:"Travel",terms:["transport","bus"]},{name:"Care",terms:["childcare"]},{name:"Waiting",terms:["wait","weeks"]}]});
    }
    const comparisons = await callApi(`/api/comparisons?study_id=${encodeURIComponent(state.activeStudyId)}`);
    populateSelect(document.getElementById("evaluation-comparison"),comparisons,"id");
    await refresh(evaluation.id);
  },event.currentTarget),{signal});
  const comparisons = await callApi(`/api/comparisons?study_id=${encodeURIComponent(state.activeStudyId)}`);
  populateSelect(document.getElementById("evaluation-comparison"),comparisons,"id");
  const comparisonParam = new URLSearchParams(location.search).get("comparison");
  if (comparisons.some((c)=>c.id===comparisonParam)) document.getElementById("evaluation-comparison").value=comparisonParam;
  await refresh();
}

export async function initReport({state,callApi,el,signal,requireActiveStudy,populateSelect}) {
  if (requireActiveStudy("report-detail","Select a study to review its evaluation reports.")) return;
  const output = document.getElementById("report-output");
  const records = await callApi(`/api/studies/${state.activeStudyId}/evaluations`);
  const selects = ["report-select","report-version-a","report-version-b"].map((id)=>document.getElementById(id));
  selects.forEach((select)=>populateSelect(select,records,"id"));
  if (!records.length) { output.textContent="No evaluations yet. Open Evaluation to review a comparison first."; return; }
  const requested = new URLSearchParams(location.search).get("id");
  selects[0].value = records.some((r)=>r.id===requested) ? requested : records.at(-1).id;
  const load = (id)=>callApi(`/api/evaluations/${encodeURIComponent(id)}`);
  function detail(container, record) {
    container.replaceChildren();
    const ai=record.sources.find((s)=>s.kind==="ai");
    container.appendChild(el("h3",{text:`Evaluation ${record.id.slice(0,8)}`}));
    const provenance = ai.provenance;
    container.appendChild(el("p",{text:`Model: ${provenance.model || provenance.supplied_generation_metadata?.model || "Unrecorded"} · Prompt: ${provenance.prompt_version || provenance.supplied_generation_metadata?.prompt_version || "Unrecorded"}`}));
    const when = provenance.generated_at || provenance.imported_at;
    const settings = provenance.parameters;
    container.appendChild(el("p",{className:"muted-copy",text:`Protocol: ${provenance.protocol_version?.slice(0,12) || provenance.supplied_generation_metadata?.protocol_version || "Unrecorded"} · ${when ? new Date(when).toLocaleString() : "Date unrecorded"}${settings ? ` · Temperature ${settings.temperature}; answer limit ${settings.max_answer_tokens} tokens` : " · Generation settings unrecorded"}`}));
    const assessment = record.automated_assessment.criteria;
    const coverage = assessment.thematic_coverage;
    container.appendChild(el("p",{text:coverage.ratio === null ? "Literal thematic coverage: unassessed." : `Literal thematic coverage: ${coverage.matched_reference_themes}/${coverage.reference_themes} themes (${Math.round(coverage.ratio*100)}%).`}));
    container.appendChild(el("p",{text:`Themes missing by literal match: ${assessment.missing_themes.names.join(", ") || "none"}.`}));
    container.appendChild(el("p",{text:`Descriptive word counts: reference ${assessment.response_specificity.reference.word_count}; AI answers ${assessment.response_specificity.ai.word_count}. These counts do not measure quality.`}));
    container.appendChild(el("p",{className:"muted-copy",text:"Automated factual consistency and contradiction ratings are unassessed; human verification is required."}));
    const source = el("details"); source.appendChild(el("summary",{text:"AI-generated interview text"}));
    source.appendChild(el("pre",{className:"evaluation-pre",text:ai.content})); container.appendChild(source);
    record.automated_assessment.themes.forEach((theme)=>container.appendChild(el("p",{text:`${theme.theme}: ${theme.reference_evidence.length ? "reference match" : "no reference match"} / ${theme.ai_evidence.length ? "AI match" : "no AI match"}`})));
    container.appendChild(el("p",{text:`${record.codes.length} evidence-linked codes; ${record.reviews.length} human review events; ${record.disagreements.length} disagreements.`}));
    record.current_reviews.forEach((r)=>container.appendChild(el("p",{text:`Human reviewer ${r.reviewer_user_id}: ${r.note} ${readableScores(r.scores)}`})));
    record.limitations.forEach((note)=>container.appendChild(el("p",{className:"muted-copy",text:note})));
  }
  async function show() {
    if (!selects[0].value) return;
    const record = await load(selects[0].value);
    detail(document.getElementById("report-detail"),record);
    const exports = document.getElementById("report-exports"); exports.replaceChildren();
    ["md","html","json"].forEach((format)=>exports.appendChild(el("a",{className:"button button--secondary",text:format === "json" ? "Export underlying JSON data" : `Export editable ${format.toUpperCase()} report`,attrs:{href:`/api/evaluations/${record.id}/exports/${format}`,download:`evaluation-${record.id}.${format}`}})));
    output.textContent="Private research report ready. Exports include evidence references, source snapshots and full review history.";
  }
  async function versions() {
    const grid = document.getElementById("report-versions"); grid.replaceChildren();
    if (!selects[1].value || !selects[2].value) return;
    const [a,b] = await Promise.all([load(selects[1].value),load(selects[2].value)]);
    const comparable = a.sources[0].sha256===b.sources[0].sha256 && JSON.stringify(a.theme_criteria)===JSON.stringify(b.theme_criteria);
    if (!comparable) grid.appendChild(el("p",{className:"evaluation-warning",text:"These evaluations use different reference material or criteria. Coverage values cannot support a controlled version comparison."}));
    [a,b].forEach((record)=>{const column=el("article");detail(column,record);grid.appendChild(column);});
  }
  const safely = (fn)=>async()=>{try {await fn();} catch(error) {output.textContent=error.message;}};
  selects[0].addEventListener("change",safely(show),{signal});
  selects.slice(1).forEach((select)=>select.addEventListener("change",safely(versions),{signal}));
  await show();
}
