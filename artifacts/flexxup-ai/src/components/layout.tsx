import { Link, useLocation } from "wouter";
import { Home, Activity, TrendingUp, UtensilsCrossed, MessageCircle, User } from "lucide-react";
import { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/home",      icon: Home,           label: "Home" },
  { href: "/workout",   icon: Activity,       label: "Train",    match: ["/workout", "/tracker"] },
  { href: "/nutrition", icon: UtensilsCrossed, label: "Nutrition" },
  { href: "/progress",  icon: TrendingUp,     label: "Progress", match: ["/progress", "/history"] },
  { href: "/chat",      icon: MessageCircle,  label: "Coach" },
  { href: "/profile",   icon: User,           label: "Profile" },
];

export function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="min-h-[100dvh] bg-black text-white flex flex-col pb-[68px]">
      <main className="flex-1 w-full max-w-md mx-auto relative">{children}</main>

      <div className="fixed bottom-0 left-0 right-0 h-[68px] bg-black/90 backdrop-blur-md border-t border-white/10 z-50">
        <div className="max-w-md mx-auto h-full flex items-center justify-around px-1">
          {NAV_ITEMS.map(({ href, icon: Icon, label, match }) => {
            const isActive = match
              ? match.some((m) => location === m || location.startsWith(m + "?"))
              : location === href || location.startsWith(href + "?");
            return (
              <Link
                key={href}
                href={href}
                className={`flex flex-col items-center justify-center flex-1 h-full transition-colors ${
                  isActive ? "text-primary" : "text-muted-foreground hover:text-white"
                }`}
              >
                <Icon className="w-[18px] h-[18px] mb-0.5" />
                <span className="text-[8px] font-bold uppercase tracking-wider">{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
