import { listCampaigns } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/campaigns — drafted and sent promotions. A manager only sees their outlet. */
export const GET = route(async (request: Request) => {
  const { ctx, outlet } = await withOutlet(request, null);
  const campaigns = await listCampaigns(ctx);
  return Response.json({
    campaigns: outlet
      ? campaigns.filter((campaign) => campaign.outletId == null || campaign.outletId === outlet)
      : campaigns,
  });
});
