const { Store } = require("../lib/jsondb");
module.exports = new Store("users", {
  encryptedFields: ["email", "passwordHash", "verificationCode"],
});
