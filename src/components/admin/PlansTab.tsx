import { Link } from '@tanstack/react-router';
import { PencilLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PricingGrid } from '@/components/PricingGrid';
export function PlansTab(){return <div className="space-y-5"><Button asChild variant="outline"><Link to="/tarifs-edit"><PencilLine/>Éditer la grille tarifaire</Link></Button><PricingGrid edit/></div>;}
