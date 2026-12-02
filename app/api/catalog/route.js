import release from "../../../package.json" with {type:"json"};
import { merchantFeed } from "../../../lib/merchant-feed.js";

export const runtime = "nodejs";

export function GET() {
  return Response.json({...merchantFeed(),version:release.version}, {headers:{"Cache-Control":"no-store"}});
}
