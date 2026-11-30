const v1 = require("./router.service");
const v2 = require("./router-v2.service");

function routeForVersion(profile, state, version = process.env.ADAPTIVE_ROUTER_VERSION || "v1") {
  if (String(version).toLowerCase() === "v2") return v2.routeV2(profile, state);
  return { version: "v1", ...v1.route(profile, state) };
}

module.exports = { routeForVersion };
