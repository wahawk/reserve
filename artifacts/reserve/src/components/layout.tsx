import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Utensils, Calendar, Search, Menu, Github } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();

  const navItems = [
    { href: "/", label: "Dashboard", icon: Utensils },
    { href: "/restaurants", label: "Restaurants", icon: Search },
    { href: "/reservations", label: "Reservations", icon: Calendar },
    { href: "/github", label: "GitHub", icon: Github },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans">
      <header className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/80 backdrop-blur-xl">
        <div className="container max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <Utensils className="w-4 h-4 text-primary-foreground" />
              </div>
              <span className="font-serif font-bold text-xl tracking-tight">Reserve.</span>
            </Link>

            <nav className="hidden md:flex items-center gap-6">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`text-sm font-medium transition-colors hover:text-primary ${
                    location === item.href ? "text-primary" : "text-muted-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <Button variant="outline" size="icon" className="md:hidden">
              <Menu className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative w-full">
        {children}
      </main>

      <footer className="w-full border-t border-border mt-auto py-8">
        <div className="container max-w-7xl mx-auto px-4 md:px-6 text-center text-sm text-muted-foreground">
          <p className="font-serif italic">&copy; {new Date().getFullYear()} Reserve. For the love of dining.</p>
        </div>
      </footer>
    </div>
  );
}
