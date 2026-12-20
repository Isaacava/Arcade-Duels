const { MongoClient } = require('mongodb');
let p;
exports.getDb = async () => {
  p = p || new MongoClient(process.env.MONGODB_URI).connect();
  return (await p).db('duels');
};
