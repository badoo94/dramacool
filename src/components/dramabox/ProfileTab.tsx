import { Coins } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@tanstack/react-router';
import { useAppStore } from '@/lib/app-store';
import { AccountStatus, ReferralPanel } from './AccountPanels';
export function ProfileTab(){const {totalCoins}=useAppStore();return <div className="space-y-6 px-4 py-5 pb-24">
 <h1 className="text-xl font-extrabold">Mon compte</h1><AccountStatus />
 <section className="flex items-center justify-between border-b border-border py-5"><div><p className="text-sm text-muted-foreground">Points de parrainage</p><p className="mt-2 text-3xl font-extrabold tabular-nums">{totalCoins.toLocaleString('fr-FR')}</p></div><Coins className="h-9 w-9 text-vip" /></section>
 <ReferralPanel /><Button asChild className="w-full"><Link to="/tarifs">Voir les abonnements VIP</Link></Button>
 </div>;}
