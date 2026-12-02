import { merchantFeed } from "../../../lib/merchant-feed.js";

export const runtime = "nodejs";

export function GET() {
  return Response.json(merchantFeed(), {headers:{"Cache-Control":"no-store"}});
}
