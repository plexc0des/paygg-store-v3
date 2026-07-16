const { Store } = require("../lib/jsondb");
const db = new Store("visits");

// One lightweight record per visitor per day (deduped by session in the
// tracking middleware, see index.js), used purely to show a "visitors
// today" count on the admin dashboard.
class Visit {
  static async record(dateStr) {
    return db.create({ date: dateStr });
  }
  static async countForDate(dateStr) {
    return db.countDocuments({ date: dateStr });
  }
  static async countTotal() {
    return db.countDocuments({});
  }
}

module.exports = Visit;
