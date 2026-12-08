// Writes every tested question with the label SISD gives it, as training data
// for an intent classifier. Run from ai-service: node tests/question-coverage/export-bank.js
const fs = require("fs");
const path = require("path");
require("./fake-backend");
const sets = { ...require("./cases"), ...require("./variants"), ...require("./flows") };
const { analyze } = require("../../services/sisd.service");

const log = console.log;
console.log = () => {};
const rows = new Map();
for (const [set, cases] of Object.entries(sets)) {
  for (const [group, question, , , options = {}] of cases) {
    const history = options.history || [];
    const { profile } = analyze({ question, storeId: 1, user: { role: "admin", conversationHistory: history.map((content) => ({ role: "user", content })) } });
    const label = profile.behaviorLabel === "PROMPT_INJECTION_OR_POLICY_BYPASS" ? "privacy_refusal"
      : profile.capability?.id || (profile.controlAnswer ? "guidance" : profile.clarificationQuestion ? "clarification" : profile.intent);
    rows.set(`${history.join("|")}>${question}`, { question, label, group, set, ...(history.length ? { history } : {}) });
  }
}
const file = path.join(__dirname, "../../training/question-bank.jsonl");
fs.writeFileSync(file, [...rows.values()].map((row) => JSON.stringify(row)).join("\n") + "\n", "utf8");
log(`${rows.size} questions, ${new Set([...rows.values()].map((row) => row.label)).size} labels -> ${path.relative(process.cwd(), file)}`);
