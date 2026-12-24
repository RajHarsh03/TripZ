import {auth} from '@clerk/nextjs/server'
import {redirect} from 'next/navigation'
import {configured} from '@/config/clerk'
import Authenticated from '@/components/authenticated'
export const dynamic='force-dynamic'
export default async function Dashboard(){
if(!configured)redirect('/sign-in')
await auth.protect()
return <Authenticated/>
}
