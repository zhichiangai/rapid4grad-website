"use client";

import type {Workspace} from "./ResearchDesk";
import { useRef, createContext, useContext, useState } from "react";

import {exampleWorkspace} from "@/lib/admin/workspace-demo";
type Demo=ReturnType<typeof exampleWorkspace>;
type StudentWorkspaceCapabilities = {
  projectSnapshot?: {projects:Workspace["projects"];at:number}|null;
  updateProjects?: React.Dispatch<React.SetStateAction<{projects:Workspace["projects"];at:number}|null>>;
  deskCache?: React.MutableRefObject<{data:Workspace;at:number}|null>;
  isAdmin?:boolean;
  demo?:Demo;
  setDemo?:React.Dispatch<React.SetStateAction<Demo>>;
  canUsePdfAudit: boolean;
};

const StudentWorkspaceCapabilitiesContext = createContext<StudentWorkspaceCapabilities>({
  canUsePdfAudit: false,
});

export function StudentWorkspaceCapabilitiesProvider({
  value,
  children,
}: {
  value: StudentWorkspaceCapabilities;
  children: React.ReactNode;
}) {
  const deskCache=useRef<{data:Workspace;at:number}|null>(null);
  const [projectSnapshot,updateProjects]=useState<{projects:Workspace["projects"];at:number}|null>(null);
  const [demo,setDemo]=useState(exampleWorkspace);
  return <StudentWorkspaceCapabilitiesContext.Provider value={value.isAdmin?{...value,demo,setDemo}:{...value,deskCache,projectSnapshot,updateProjects}}>{children}</StudentWorkspaceCapabilitiesContext.Provider>;
}

export function useStudentWorkspaceCapabilities() {
  return useContext(StudentWorkspaceCapabilitiesContext);
}
