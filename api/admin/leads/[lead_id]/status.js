export { handleStatusRequest } from "../../status.js";
import { handleStatusRequest } from "../../status.js";

export default function handler(req, res) {
  return handleStatusRequest(req, res);
}
