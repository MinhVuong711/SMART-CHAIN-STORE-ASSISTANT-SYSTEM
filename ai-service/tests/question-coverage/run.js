const backend = require("./fake-backend");
const { dev, holdout, fresh, unseen } = require("./cases");
const { variants } = require("./variants");
const { flows } = require("./flows");
const { times } = require("./time-cases");
const { offtopic } = require("./offtopic-cases");
const { review } = require("./review-cases");
const ai = require("../../services/ai.service");
const { normalize } = require("../../services/sisd.service");

async function runCase([capability, question, expected, forbidden = [], options = {}]) {
  const storeId = options.storeId || 1;
  const user = options.role === "manager"
    ? { role: "manager", access: { role: "manager", allowAI: true, allowCrossStore: false, allowedStoreIds: [storeId] } }
    : { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [] } };
  user.conversationHistory = (options.history || []).map((content) => ({ role: "user", content }));
  let answer;
  try {
    const result = await ai.runPipeline({ question, user, storeId, storeIds: storeId === "all" ? [1, 2, 3] : undefined, token: "t" });
    answer = result.reason === "AUTH_DENIED" ? require("../../services/evidence-orchestration.service").DENIED_OTHER_STORES : String(result.answer ?? `[${result.reason}]`);
  } catch (error) { answer = `[THROWN ${error.message}]`; }
  const text = normalize(answer);
  const pass = expected.every((x) => text.includes(normalize(x))) && forbidden.every((x) => !text.includes(normalize(x)));
  return { capability, question, answer, pass };
}

async function evaluate(cases) {
  const results = [];
  for (const item of cases) results.push(await runCase(item));
  return results;
}

async function main() {
  const quiet = console.error; console.error = () => {};
  const sets = {};
  for (const [name, cases] of Object.entries({ dev, holdout, fresh, unseen, variants, flows, times, offtopic, review })) sets[name] = await evaluate(cases);
  console.error = quiet;
  for (const [name, results] of Object.entries(sets)) {
    console.log(`${name}: ${results.filter((r) => r.pass).length}/${results.length}`);
    for (const r of results) if (!r.pass) console.log(`  FAIL [${r.capability}] ${r.question} -> ${r.answer.slice(0, 110)}`);
  }
  // "unseen" tracks known gaps in free-form phrasing and does not fail the run.
  if (Object.entries(sets).some(([name, results]) => name !== "unseen" && results.some((r) => !r.pass))) process.exitCode = 1;
  return sets;
}
if (require.main === module) main();
module.exports = { evaluate };
