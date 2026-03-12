import { motion } from "framer-motion";
import { Link } from "wouter";
import { UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }} 
      animate={{ opacity: 1, y: 0 }} 
      className="flex flex-col items-center justify-center min-h-[70vh] px-4 text-center"
    >
      <div className="w-20 h-20 bg-muted rounded-full flex items-center justify-center mb-6">
        <UtensilsCrossed className="w-10 h-10 text-muted-foreground" />
      </div>
      <h1 className="text-4xl font-serif font-bold mb-4">Table Not Found</h1>
      <p className="text-lg text-muted-foreground max-w-md mb-8">
        We couldn't find the page you're looking for. It might have been moved or removed.
      </p>
      <Link href="/">
        <Button size="lg" className="hover-elevate px-8 font-medium">
          Return to Lobby
        </Button>
      </Link>
    </motion.div>
  );
}
