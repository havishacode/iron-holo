import { handleScan, clientIp, respond } from './_core.js';

export default async function handler(req, res) {
  respond(res, await handleScan(req.method, req.body, clientIp(req)));
}
