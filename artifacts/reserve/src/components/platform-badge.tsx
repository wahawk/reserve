import { Badge } from "@/components/ui/badge";

interface PlatformBadgeProps {
  platform: "opentable" | "resy" | "tock" | "unknown";
}

export function PlatformBadge({ platform }: PlatformBadgeProps) {
  switch (platform) {
    case "opentable":
      return <Badge className="bg-[#DA3743] hover:bg-[#DA3743]/90 text-white border-transparent">OpenTable</Badge>;
    case "resy":
      return <Badge className="bg-[#E22E42] hover:bg-[#E22E42]/90 text-white border-transparent">Resy</Badge>;
    case "tock":
      return <Badge className="bg-[#000000] hover:bg-[#000000]/80 dark:bg-white dark:text-black dark:hover:bg-gray-200 text-white border-transparent">Tock</Badge>;
    default:
      return <Badge variant="secondary" className="text-muted-foreground border-muted-foreground/20">Unknown</Badge>;
  }
}
