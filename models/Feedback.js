const { Store } = require("../lib/jsondb");
const db = new Store("feedbacks");

class Feedback {
  static async create(data) {
    return db.create({ ...data });
  }
  static async findAll() { return db.find({}); }
  static async findByUserId(userId) {
    return db.find({ userId });
  }
  static async findLastByUser(userId) {
    const userFbs = await db.find({ userId });
    userFbs.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
    return userFbs[0] || null;
  }
}

module.exports = Feedback;
