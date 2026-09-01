"use strict";

const loaded = require("./dist/index.cjs");
const plugin = loaded.default || loaded;
module.exports = plugin;
for (const [key, value] of Object.entries(loaded)) {
  if (key !== "default") {
    module.exports[key] = value;
  }
}
