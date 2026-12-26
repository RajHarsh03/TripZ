import {clerkMiddleware} from '@clerk/nextjs/server'
import {NextResponse} from 'next/server'
import {configured} from './config/clerk'
export default configured ? clerkMiddleware({signInUrl:'/sign-in'}) : ()=>NextResponse.next()
export const config={matcher:['/','/invite','/dashboard/:path*','/sign-in/:path*','/sign-up/:path*']}
