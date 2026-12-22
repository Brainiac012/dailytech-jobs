"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } }
        });
        if (error) throw error;
        setMessage("Registration received. Check your email if confirmation is required. Your account will remain pending until the administrator approves it.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace("/");
        router.refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:24,background:"#f5f7fc",fontFamily:"Arial,sans-serif"}}>
      <section style={{width:"100%",maxWidth:440,background:"#fff",padding:36,borderRadius:18,border:"1px solid #e7ebf3",boxShadow:"0 18px 50px #15284b10"}}>
        <Link href="/" style={{color:"#315ede",fontWeight:700,textDecoration:"none"}}>DailyTech Jobs</Link>
        <p style={{fontSize:11,letterSpacing:2,color:"#315ede",fontWeight:700,marginTop:30}}>MEMBERS-ONLY JOB PLATFORM</p>
        <h1 style={{fontSize:29,color:"#101b35",margin:"8px 0"}}>{mode === "signin" ? "Welcome back" : "Create your account"}</h1>
        <p style={{color:"#758198",fontSize:14,lineHeight:1.6}}>Access US software opportunities after your membership is approved.</p>
        <form onSubmit={submit} style={{display:"grid",gap:13,marginTop:25}}>
          {mode === "signup" && <input required value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Full name" style={fieldStyle}/>}
          <input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email address" style={fieldStyle}/>
          <input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password (at least 8 characters)" style={fieldStyle}/>
          <button disabled={busy} style={{padding:14,border:0,borderRadius:9,background:"#315ede",color:"#fff",fontWeight:700,cursor:"pointer"}}>{busy ? "Please wait..." : mode === "signin" ? "Sign in" : "Create account"}</button>
        </form>
        {message && <p role="status" style={{background:"#f2f5fb",padding:12,borderRadius:8,color:"#34415b",fontSize:13,lineHeight:1.5}}>{message}</p>}
        <p style={{fontSize:13,color:"#758198",marginTop:22}}>
          {mode === "signin" ? "New here? " : "Already registered? "}
          <button onClick={()=>{setMode(mode === "signin" ? "signup" : "signin");setMessage("");}} style={{border:0,background:"none",color:"#315ede",fontWeight:700,cursor:"pointer"}}>
            {mode === "signin" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </section>
    </main>
  );
}

const fieldStyle: React.CSSProperties = {width:"100%",padding:14,border:"1px solid #dfe5ef",borderRadius:9,fontSize:14,outlineColor:"#315ede"};
