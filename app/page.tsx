'use client'

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { callAIAgent, uploadFiles, AIAgentResponse } from '@/lib/aiAgent'
import { cn } from '@/lib/utils'
import {
  FiGrid, FiPlus, FiSearch, FiChevronDown, FiChevronRight, FiUser,
  FiClock, FiTarget, FiAlertTriangle, FiFileText, FiSettings,
  FiArrowLeft, FiDownload, FiEdit, FiTrash2, FiCheck, FiX,
  FiUpload, FiMail, FiHash, FiMessageSquare, FiSave, FiExternalLink,
  FiChevronUp, FiFilter, FiList, FiBookOpen, FiLayers, FiActivity,
  FiClipboard, FiCheckCircle, FiInfo, FiRefreshCw
} from 'react-icons/fi'
import { HiOutlineDocumentText, HiOutlineExclamationTriangle } from 'react-icons/hi'

// ─── Constants ────────────────────────────────────────────────────────────────
const MANAGER_AGENT_ID = '699a8cb5c2eec05acd279dbb'
const EDITOR_AGENT_ID = '699a8cb51676293aa91a97bf'
const STORAGE_KEY = 'brd-generator-projects'

const GENERATION_PHASES = [
  'Extracting emails from Gmail...',
  'Filtering Slack messages...',
  'Analyzing uploaded documents...',
  'Synthesizing BRD document...',
]

const BRD_SECTIONS = [
  { key: 'executive_summary', label: 'Executive Summary', icon: FiBookOpen },
  { key: 'business_objectives', label: 'Business Objectives', icon: FiTarget },
  { key: 'stakeholder_analysis', label: 'Stakeholder Analysis', icon: FiUser },
  { key: 'functional_requirements', label: 'Functional Requirements', icon: FiClipboard },
  { key: 'non_functional_requirements', label: 'Non-Functional Requirements', icon: FiLayers },
  { key: 'assumptions', label: 'Assumptions', icon: FiInfo },
  { key: 'constraints', label: 'Constraints', icon: FiAlertTriangle },
  { key: 'success_metrics', label: 'Success Metrics', icon: FiActivity },
  { key: 'timeline', label: 'Project Timeline', icon: FiClock },
  { key: 'traceability_matrix', label: 'Traceability Matrix', icon: FiGrid },
  { key: 'stakeholder_sentiment_summary', label: 'Sentiment Summary', icon: FiMessageSquare },
]

// ─── Types ────────────────────────────────────────────────────────────────────
type AppView = 'dashboard' | 'config' | 'review'
type ProjectStatus = 'draft' | 'in_review' | 'finalized'

interface BRDProject {
  id: string
  name: string
  description: string
  status: ProjectStatus
  createdAt: string
  updatedAt: string
  sources: { gmail: boolean; slack: boolean; documents: boolean; documentCount: number }
  brdData: any
  conflicts: any[]
  editHistory: Array<{ command: string; summary: string; timestamp: string }>
}

interface NotificationState {
  type: 'success' | 'error' | 'info'
  message: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function safeParseResult(result: AIAgentResponse) {
  if (!result.success) return null
  let data = result.response?.result
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { return null }
  }
  return data
}

function safeArray(val: any): any[] {
  return Array.isArray(val) ? val : []
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

function formatDate(dateStr: string) {
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric'
    })
  } catch { return dateStr }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function InlineNotification({ notification, onDismiss }: {
  notification: NotificationState | null
  onDismiss: () => void
}) {
  useEffect(() => {
    if (notification) {
      const t = setTimeout(onDismiss, 4500)
      return () => clearTimeout(t)
    }
  }, [notification, onDismiss])

  if (!notification) return null

  const styles = {
    success: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    info: 'bg-blue-50 border-blue-200 text-blue-800',
  }
  const icons = {
    success: <FiCheckCircle className="w-4 h-4 flex-shrink-0" />,
    error: <HiOutlineExclamationTriangle className="w-4 h-4 flex-shrink-0" />,
    info: <FiInfo className="w-4 h-4 flex-shrink-0" />,
  }

  return (
    <div className={cn(
      'flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-medium mb-4 animate-in fade-in slide-in-from-top-2 duration-300',
      styles[notification.type]
    )}>
      {icons[notification.type]}
      <span className="flex-1">{notification.message}</span>
      <button onClick={onDismiss} className="hover:opacity-70 transition-opacity">
        <FiX className="w-4 h-4" />
      </button>
    </div>
  )
}

function StatusBadge({ status }: { status: ProjectStatus }) {
  const styles = {
    draft: 'bg-slate-100 text-slate-600 border-slate-200',
    in_review: 'bg-amber-50 text-amber-700 border-amber-200',
    finalized: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  }
  const labels = { draft: 'Draft', in_review: 'In Review', finalized: 'Finalized' }

  return (
    <span className={cn(
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border',
      styles[status]
    )}>
      {labels[status]}
    </span>
  )
}

function SectionSkeleton() {
  return (
    <div className="animate-pulse space-y-3">
      <div className="h-4 bg-slate-200 rounded w-3/4" />
      <div className="h-4 bg-slate-200 rounded w-full" />
      <div className="h-4 bg-slate-200 rounded w-5/6" />
      <div className="h-4 bg-slate-200 rounded w-2/3" />
    </div>
  )
}

function CitationBadge({ citation }: { citation: string }) {
  if (!citation) return null
  const isEmail = citation.toLowerCase().includes('email') || citation.toLowerCase().includes('gmail')
  const isSlack = citation.toLowerCase().includes('slack')
  const Icon = isEmail ? FiMail : isSlack ? FiHash : FiFileText

  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-xs border border-slate-200 font-mono">
      <Icon className="w-3 h-3" />
      <span className="max-w-[180px] truncate">{citation}</span>
    </span>
  )
}

function EmptyState({ onNewBRD }: { onNewBRD: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-8">
      <div className="relative mb-8">
        <div className="w-24 h-24 rounded-2xl bg-slate-100 flex items-center justify-center">
          <HiOutlineDocumentText className="w-12 h-12 text-slate-400" />
        </div>
        <div className="absolute -top-2 -right-2 w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center border border-blue-100">
          <FiMail className="w-5 h-5 text-blue-400" />
        </div>
        <div className="absolute -bottom-2 -left-2 w-10 h-10 rounded-xl bg-purple-50 flex items-center justify-center border border-purple-100">
          <FiHash className="w-5 h-5 text-purple-400" />
        </div>
      </div>
      <h3 className="text-xl font-semibold text-slate-900 mb-2">Create your first BRD</h3>
      <p className="text-slate-500 text-center max-w-md mb-6 leading-relaxed">
        Pull requirements from Gmail, Slack, and documents to automatically generate
        comprehensive Business Requirements Documents.
      </p>
      <button
        onClick={onNewBRD}
        className="inline-flex items-center gap-2 px-6 py-3 bg-slate-900 text-white rounded-xl font-medium hover:bg-slate-800 transition-colors shadow-md"
      >
        <FiPlus className="w-4 h-4" />
        New BRD Project
      </button>
    </div>
  )
}

function GeneratingOverlay({ phase }: { phase: string }) {
  return (
    <div className="fixed inset-0 z-50 bg-white/80 backdrop-blur-sm flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-10 max-w-md w-full mx-4 text-center">
        <div className="relative w-16 h-16 mx-auto mb-6">
          <div className="absolute inset-0 rounded-full border-4 border-slate-100" />
          <div className="absolute inset-0 rounded-full border-4 border-slate-900 border-t-transparent animate-spin" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900 mb-2">Generating BRD</h3>
        <p className="text-slate-500 text-sm mb-4">{phase}</p>
        <div className="flex justify-center gap-2">
          {GENERATION_PHASES.map((p, i) => (
            <div
              key={i}
              className={cn(
                'w-2 h-2 rounded-full transition-colors duration-300',
                p === phase ? 'bg-slate-900' : 'bg-slate-200'
              )}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Main Page Component ──────────────────────────────────────────────────────

export default function Page() {
  // ─── View State ─────────────────────────────────────────────────────────────
  const [currentView, setCurrentView] = useState<AppView>('dashboard')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [notification, setNotification] = useState<NotificationState | null>(null)

  // ─── Projects State ─────────────────────────────────────────────────────────
  const [projects, setProjects] = useState<BRDProject[]>([])
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  // ─── Configuration State ────────────────────────────────────────────────────
  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [gmailEnabled, setGmailEnabled] = useState(false)
  const [gmailQuery, setGmailQuery] = useState('')
  const [gmailDateFrom, setGmailDateFrom] = useState('')
  const [gmailDateTo, setGmailDateTo] = useState('')
  const [slackEnabled, setSlackEnabled] = useState(false)
  const [slackChannels, setSlackChannels] = useState<string[]>([])
  const [slackChannelInput, setSlackChannelInput] = useState('')
  const [slackDateFrom, setSlackDateFrom] = useState('')
  const [slackDateTo, setSlackDateTo] = useState('')
  const [docsEnabled, setDocsEnabled] = useState(false)
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([])
  const [assetIds, setAssetIds] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ─── Generation State ───────────────────────────────────────────────────────
  const [generating, setGenerating] = useState(false)
  const [generationPhase, setGenerationPhase] = useState(GENERATION_PHASES[0])
  const [generationError, setGenerationError] = useState<string | null>(null)

  // ─── BRD Review State ───────────────────────────────────────────────────────
  const [brdData, setBrdData] = useState<any>(null)
  const [conflicts, setConflicts] = useState<any[]>([])
  const [metadata, setMetadata] = useState<any>(null)
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(BRD_SECTIONS.map(s => s.key)))
  const [activeSection, setActiveSection] = useState<string>('executive_summary')
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const [rightTab, setRightTab] = useState<'conflicts' | 'editor'>('conflicts')

  // ─── Editor State ───────────────────────────────────────────────────────────
  const [editCommand, setEditCommand] = useState('')
  const [editing, setEditing] = useState(false)
  const [editHistory, setEditHistory] = useState<Array<{ command: string; summary: string; timestamp: string }>>([])
  const [downloadFormat, setDownloadFormat] = useState<'pdf' | 'docx'>('pdf')
  const [downloading, setDownloading] = useState(false)

  // ─── Active project helper ──────────────────────────────────────────────────
  const activeProject = useMemo(
    () => projects.find(p => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  )

  // ─── Persistence ────────────────────────────────────────────────────────────
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) setProjects(JSON.parse(stored))
    } catch {}
  }, [])

  useEffect(() => {
    if (projects.length > 0) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(projects)) } catch {}
    }
  }, [projects])

  // ─── Generation phase cycling ───────────────────────────────────────────────
  useEffect(() => {
    if (!generating) return
    let idx = 0
    const interval = setInterval(() => {
      idx = (idx + 1) % GENERATION_PHASES.length
      setGenerationPhase(GENERATION_PHASES[idx])
    }, 3500)
    return () => clearInterval(interval)
  }, [generating])

  // ─── Notification helper ────────────────────────────────────────────────────
  const notify = useCallback((type: NotificationState['type'], message: string) => {
    setNotification({ type, message })
  }, [])

  // ─── Navigation ─────────────────────────────────────────────────────────────
  const goToDashboard = useCallback(() => {
    setCurrentView('dashboard')
    setActiveProjectId(null)
  }, [])

  const goToConfig = useCallback(() => {
    setProjectName('')
    setProjectDescription('')
    setGmailEnabled(false)
    setGmailQuery('')
    setGmailDateFrom('')
    setGmailDateTo('')
    setSlackEnabled(false)
    setSlackChannels([])
    setSlackChannelInput('')
    setSlackDateFrom('')
    setSlackDateTo('')
    setDocsEnabled(false)
    setUploadedFiles([])
    setAssetIds([])
    setGenerationError(null)
    setCurrentView('config')
  }, [])

  const openProject = useCallback((project: BRDProject) => {
    setActiveProjectId(project.id)
    setBrdData(project.brdData)
    setConflicts(safeArray(project.conflicts))
    setEditHistory(safeArray(project.editHistory))
    setExpandedSections(new Set(BRD_SECTIONS.map(s => s.key)))
    setCurrentView('review')
  }, [])

  // ─── Slack channel management ───────────────────────────────────────────────
  const addSlackChannel = useCallback(() => {
    const ch = slackChannelInput.trim()
    if (ch && !slackChannels.includes(ch)) {
      setSlackChannels(prev => [...prev, ch])
      setSlackChannelInput('')
    }
  }, [slackChannelInput, slackChannels])

  const removeSlackChannel = useCallback((ch: string) => {
    setSlackChannels(prev => prev.filter(c => c !== ch))
  }, [])

  // ─── File upload ────────────────────────────────────────────────────────────
  const handleFileDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const files = Array.from(e.dataTransfer.files).filter(f =>
      /\.(pdf|docx?|txt)$/i.test(f.name)
    )
    if (files.length > 0) setUploadedFiles(prev => [...prev, ...files])
  }, [])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(f =>
      /\.(pdf|docx?|txt)$/i.test(f.name)
    )
    if (files.length > 0) setUploadedFiles(prev => [...prev, ...files])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [])

  const removeFile = useCallback((idx: number) => {
    setUploadedFiles(prev => prev.filter((_, i) => i !== idx))
  }, [])

  // ─── Section toggle ────────────────────────────────────────────────────────
  const toggleSection = useCallback((key: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const scrollToSection = useCallback((key: string) => {
    setActiveSection(key)
    if (!expandedSections.has(key)) {
      setExpandedSections(prev => new Set([...prev, key]))
    }
    setTimeout(() => {
      sectionRefs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 100)
  }, [expandedSections])

  // ─── Generate BRD ──────────────────────────────────────────────────────────
  const handleGenerate = useCallback(async () => {
    if (!projectName.trim()) {
      notify('error', 'Please enter a project name.')
      return
    }
    if (!gmailEnabled && !slackEnabled && !docsEnabled) {
      notify('error', 'Please enable at least one data source.')
      return
    }

    setGenerating(true)
    setGenerationError(null)
    setGenerationPhase(GENERATION_PHASES[0])

    try {
      let finalAssetIds = assetIds
      if (docsEnabled && uploadedFiles.length > 0 && assetIds.length === 0) {
        const uploadResult = await uploadFiles(uploadedFiles)
        if (uploadResult.success) {
          finalAssetIds = uploadResult.asset_ids
          setAssetIds(finalAssetIds)
        }
      }

      const message = JSON.stringify({
        project_name: projectName,
        project_description: projectDescription,
        sources: {
          gmail: gmailEnabled ? {
            query: gmailQuery,
            date_range: { from: gmailDateFrom, to: gmailDateTo }
          } : null,
          slack: slackEnabled ? {
            channels: slackChannels,
            date_range: { from: slackDateFrom, to: slackDateTo }
          } : null,
          documents: docsEnabled ? {
            file_names: uploadedFiles.map(f => f.name),
            asset_ids: finalAssetIds
          } : null
        }
      })

      const result = await callAIAgent(message, MANAGER_AGENT_ID, {
        assets: finalAssetIds.length > 0 ? finalAssetIds : undefined
      })

      const data = safeParseResult(result)

      if (!data) {
        setGenerationError(result.error || 'Failed to generate BRD. Please try again.')
        setGenerating(false)
        notify('error', 'BRD generation failed. Please try again.')
        return
      }

      const brd = data.brd || data
      const conflictsArr = safeArray(data.conflicts)
      const meta = data.metadata || null

      const newProject: BRDProject = {
        id: generateId(),
        name: projectName,
        description: projectDescription,
        status: conflictsArr.length > 0 ? 'in_review' : 'draft',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        sources: {
          gmail: gmailEnabled,
          slack: slackEnabled,
          documents: docsEnabled,
          documentCount: uploadedFiles.length
        },
        brdData: brd,
        conflicts: conflictsArr,
        editHistory: []
      }

      setProjects(prev => [newProject, ...prev])
      setActiveProjectId(newProject.id)
      setBrdData(brd)
      setConflicts(conflictsArr)
      setMetadata(meta)
      setEditHistory([])
      setGenerating(false)
      setCurrentView('review')
      notify('success', 'BRD generated successfully!')
    } catch (err: any) {
      setGenerating(false)
      setGenerationError(err.message || 'An unexpected error occurred.')
      notify('error', 'An unexpected error occurred during generation.')
    }
  }, [
    projectName, projectDescription, gmailEnabled, gmailQuery, gmailDateFrom, gmailDateTo,
    slackEnabled, slackChannels, slackDateFrom, slackDateTo,
    docsEnabled, uploadedFiles, assetIds, notify
  ])

  // ─── Apply Edit ─────────────────────────────────────────────────────────────
  const handleApplyEdit = useCallback(async () => {
    if (!editCommand.trim() || !brdData) return
    setEditing(true)

    try {
      const editMessage = JSON.stringify({
        command: editCommand,
        current_brd: brdData
      })

      const result = await callAIAgent(editMessage, EDITOR_AGENT_ID)
      const data = safeParseResult(result)

      if (data) {
        const editedSections = safeArray(data.edited_sections)
        const editSummary = data.edit_summary || 'Edit applied'

        if (editedSections.length > 0) {
          const updatedBrd = { ...brdData }
          editedSections.forEach((edit: any) => {
            const sectionKey = edit.section_name?.toLowerCase().replace(/\s+/g, '_')
            if (sectionKey && updatedBrd[sectionKey] !== undefined) {
              if (typeof updatedBrd[sectionKey] === 'string') {
                updatedBrd[sectionKey] = edit.updated_content
              }
            }
          })
          setBrdData(updatedBrd)
        } else if (data.full_brd_updated) {
          let updatedBrd = data.full_brd_updated
          if (typeof updatedBrd === 'string') {
            try { updatedBrd = JSON.parse(updatedBrd) } catch {}
          }
          if (typeof updatedBrd === 'object') setBrdData(updatedBrd)
        }

        const newEdit = {
          command: editCommand,
          summary: editSummary,
          timestamp: new Date().toISOString()
        }
        setEditHistory(prev => [newEdit, ...prev])

        if (activeProjectId) {
          setProjects(prev => prev.map(p =>
            p.id === activeProjectId
              ? { ...p, brdData: brdData, editHistory: [newEdit, ...safeArray(p.editHistory)], updatedAt: new Date().toISOString() }
              : p
          ))
        }

        const artifactFiles = result.module_outputs?.artifact_files
        if (Array.isArray(artifactFiles) && artifactFiles.length > 0) {
          notify('success', 'Edit applied! Document file generated.')
        } else {
          notify('success', 'Edit applied successfully.')
        }
      } else {
        notify('error', result.error || 'Failed to apply edit.')
      }

      setEditCommand('')
    } catch (err: any) {
      notify('error', err.message || 'Failed to apply edit.')
    } finally {
      setEditing(false)
    }
  }, [editCommand, brdData, activeProjectId, notify])

  // ─── Download BRD ───────────────────────────────────────────────────────────
  const handleDownload = useCallback(async () => {
    if (!brdData) return
    setDownloading(true)

    try {
      const downloadMessage = JSON.stringify({
        command: `Export the complete BRD document as ${downloadFormat.toUpperCase()}. Include all sections with proper formatting.`,
        current_brd: brdData
      })

      const result = await callAIAgent(downloadMessage, EDITOR_AGENT_ID)
      const artifactFiles = result.module_outputs?.artifact_files

      if (Array.isArray(artifactFiles) && artifactFiles.length > 0) {
        const fileUrl = artifactFiles[0].file_url
        if (fileUrl) {
          window.open(fileUrl, '_blank')
          notify('success', `BRD exported as ${downloadFormat.toUpperCase()} successfully.`)
        }
      } else {
        const textContent = buildPlainTextBRD(brdData)
        const blob = new Blob([textContent], { type: 'text/plain' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${activeProject?.name || 'BRD'}_export.txt`
        a.click()
        URL.revokeObjectURL(url)
        notify('info', 'Exported as plain text (agent file generation unavailable).')
      }
    } catch {
      notify('error', 'Failed to export BRD.')
    } finally {
      setDownloading(false)
    }
  }, [brdData, downloadFormat, activeProject, notify])

  // ─── Plain text BRD builder (fallback) ──────────────────────────────────────
  function buildPlainTextBRD(brd: any): string {
    const lines: string[] = ['BUSINESS REQUIREMENTS DOCUMENT', '='.repeat(40), '']
    if (brd.executive_summary) {
      lines.push('EXECUTIVE SUMMARY', '-'.repeat(30), brd.executive_summary, '')
    }
    safeArray(brd.business_objectives).forEach((obj: any) => {
      lines.push(`Objective: ${obj.objective}`, `  ${obj.description}`, `  Source: ${obj.source_citations}`, '')
    })
    safeArray(brd.functional_requirements).forEach((req: any) => {
      lines.push(`[${req.id}] ${req.requirement} (Priority: ${req.priority})`, `  Source: ${req.source_citations}`, '')
    })
    safeArray(brd.non_functional_requirements).forEach((req: any) => {
      lines.push(`[${req.id}] ${req.requirement} (${req.category})`, `  Source: ${req.source_citations}`, '')
    })
    safeArray(brd.assumptions).forEach((a: any) => lines.push(`- ${a.assumption}`, ''))
    safeArray(brd.constraints).forEach((c: any) => lines.push(`- ${c.constraint}`, ''))
    safeArray(brd.success_metrics).forEach((m: any) => lines.push(`${m.metric}: ${m.target}`, ''))
    safeArray(brd.timeline).forEach((t: any) => lines.push(`${t.milestone} - ${t.target_date}`, ''))
    if (brd.stakeholder_sentiment_summary) {
      lines.push('', 'STAKEHOLDER SENTIMENT', '-'.repeat(30), brd.stakeholder_sentiment_summary)
    }
    return lines.join('\n')
  }

  // ─── Save Draft ─────────────────────────────────────────────────────────────
  const handleSaveDraft = useCallback(() => {
    if (!activeProjectId || !brdData) return
    setProjects(prev => prev.map(p =>
      p.id === activeProjectId
        ? { ...p, brdData, conflicts, editHistory, updatedAt: new Date().toISOString() }
        : p
    ))
    notify('success', 'Draft saved.')
  }, [activeProjectId, brdData, conflicts, editHistory, notify])

  // ─── Resolve conflict ──────────────────────────────────────────────────────
  const resolveConflict = useCallback((conflictId: string) => {
    setConflicts(prev => prev.filter(c => c.conflict_id !== conflictId))
    if (activeProjectId) {
      setProjects(prev => prev.map(p =>
        p.id === activeProjectId
          ? { ...p, conflicts: safeArray(p.conflicts).filter((c: any) => c.conflict_id !== conflictId) }
          : p
      ))
    }
    notify('info', 'Conflict resolved.')
  }, [activeProjectId, notify])

  // ─── Delete project ─────────────────────────────────────────────────────────
  const deleteProject = useCallback((projectId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setProjects(prev => prev.filter(p => p.id !== projectId))
    if (activeProjectId === projectId) {
      setActiveProjectId(null)
      setCurrentView('dashboard')
    }
    notify('info', 'Project deleted.')
  }, [activeProjectId, notify])

  // ─── Filtered projects ─────────────────────────────────────────────────────
  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects
    const q = searchQuery.toLowerCase()
    return projects.filter(p =>
      p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    )
  }, [projects, searchQuery])

  // Count conflicts per section
  const conflictsBySection = useMemo(() => {
    const map: Record<string, number> = {}
    safeArray(conflicts).forEach((c: any) => {
      const key = c.affected_section?.toLowerCase().replace(/\s+/g, '_') || 'unknown'
      map[key] = (map[key] || 0) + 1
    })
    return map
  }, [conflicts])

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-screen overflow-hidden" style={{ background: 'linear-gradient(135deg, hsl(210 20% 97%) 0%, hsl(220 25% 95%) 35%, hsl(200 20% 96%) 70%, hsl(230 15% 97%) 100%)' }}>
      {generating && <GeneratingOverlay phase={generationPhase} />}

      {/* ─── Sidebar ────────────────────────────────────────────────────────── */}
      <aside className={cn(
        'flex flex-col border-r border-slate-200 bg-slate-50/90 backdrop-blur-md transition-all duration-300 flex-shrink-0',
        sidebarCollapsed ? 'w-16' : 'w-64'
      )}>
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-5 border-b border-slate-200">
          <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center flex-shrink-0">
            <HiOutlineDocumentText className="w-5 h-5 text-white" />
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-slate-900 tracking-tight truncate">BRD Generator</h1>
              <p className="text-[10px] text-slate-400 font-medium tracking-wide uppercase">Pro</p>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-shrink-0 p-3 space-y-1">
          <button
            onClick={goToDashboard}
            className={cn(
              'flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-medium transition-colors',
              currentView === 'dashboard'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <FiGrid className="w-4 h-4 flex-shrink-0" />
            {!sidebarCollapsed && <span>Dashboard</span>}
          </button>
          <button
            onClick={goToConfig}
            className={cn(
              'flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-medium transition-colors',
              currentView === 'config'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <FiPlus className="w-4 h-4 flex-shrink-0" />
            {!sidebarCollapsed && <span>New BRD</span>}
          </button>
        </nav>

        {/* Project List */}
        {!sidebarCollapsed && (
          <div className="flex-1 overflow-y-auto px-3 pb-3">
            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-3 mb-2 mt-2">Projects</p>
            <div className="space-y-1">
              {projects.slice(0, 20).map(project => (
                <button
                  key={project.id}
                  onClick={() => openProject(project)}
                  className={cn(
                    'flex items-center gap-2 w-full px-3 py-2 rounded-lg text-left text-sm transition-colors group',
                    activeProjectId === project.id
                      ? 'bg-slate-200/70 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100'
                  )}
                >
                  <FiFileText className="w-3.5 h-3.5 flex-shrink-0 text-slate-400" />
                  <span className="truncate flex-1 text-xs">{project.name}</span>
                  <StatusBadge status={project.status} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Collapse toggle */}
        <div className="p-3 border-t border-slate-200">
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="flex items-center gap-3 w-full px-3 py-2 rounded-xl text-sm text-slate-500 hover:bg-slate-100 transition-colors"
          >
            {sidebarCollapsed ? <FiChevronRight className="w-4 h-4" /> : <FiChevronDown className="w-4 h-4" />}
            {!sidebarCollapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {/* ─── Main Content ──────────────────────────────────────────────────── */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto p-6">
          <InlineNotification notification={notification} onDismiss={() => setNotification(null)} />

          {/* ─── Dashboard View ─────────────────────────────────────────────── */}
          {currentView === 'dashboard' && (
            <div>
              {/* Header */}
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">Dashboard</h2>
                  <p className="text-sm text-slate-500 mt-1">Manage your Business Requirements Documents</p>
                </div>
                <button
                  onClick={goToConfig}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors shadow-md"
                >
                  <FiPlus className="w-4 h-4" />
                  New BRD
                </button>
              </div>

              {/* Search */}
              {projects.length > 0 && (
                <div className="relative mb-6">
                  <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search projects..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 transition-all"
                  />
                </div>
              )}

              {/* Projects Grid or Empty State */}
              {filteredProjects.length === 0 && projects.length === 0 ? (
                <EmptyState onNewBRD={goToConfig} />
              ) : filteredProjects.length === 0 ? (
                <p className="text-center text-slate-400 py-12">No projects match your search.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredProjects.map(project => (
                    <div
                      key={project.id}
                      onClick={() => openProject(project)}
                      className="group bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] p-5 shadow-sm hover:shadow-md transition-all cursor-pointer hover:border-slate-300"
                    >
                      <div className="flex items-start justify-between mb-3">
                        <h3 className="text-sm font-semibold text-slate-900 truncate pr-2">{project.name}</h3>
                        <StatusBadge status={project.status} />
                      </div>
                      <p className="text-xs text-slate-500 line-clamp-2 mb-4 leading-relaxed">{project.description || 'No description'}</p>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {project.sources.gmail && (
                            <span className="w-6 h-6 rounded-md bg-blue-50 flex items-center justify-center" title="Gmail">
                              <FiMail className="w-3 h-3 text-blue-500" />
                            </span>
                          )}
                          {project.sources.slack && (
                            <span className="w-6 h-6 rounded-md bg-purple-50 flex items-center justify-center" title="Slack">
                              <FiHash className="w-3 h-3 text-purple-500" />
                            </span>
                          )}
                          {project.sources.documents && (
                            <span className="w-6 h-6 rounded-md bg-amber-50 flex items-center justify-center" title="Documents">
                              <FiFileText className="w-3 h-3 text-amber-500" />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-400">{formatDate(project.createdAt)}</span>
                          <button
                            onClick={(e) => deleteProject(project.id, e)}
                            className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500"
                          >
                            <FiTrash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ─── Configuration View ────────────────────────────────────────── */}
          {currentView === 'config' && (
            <div className="max-w-3xl mx-auto">
              {/* Breadcrumb */}
              <div className="flex items-center gap-2 text-sm text-slate-400 mb-6">
                <button onClick={goToDashboard} className="hover:text-slate-600 transition-colors">Dashboard</button>
                <FiChevronRight className="w-3.5 h-3.5" />
                <span className="text-slate-900 font-medium">New BRD</span>
              </div>

              <h2 className="text-2xl font-semibold text-slate-900 tracking-tight mb-2">Configure BRD Project</h2>
              <p className="text-sm text-slate-500 mb-8">Set up your data sources and generate a comprehensive BRD.</p>

              {generationError && (
                <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm mb-6">
                  <HiOutlineExclamationTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{generationError}</span>
                </div>
              )}

              {/* Project Details */}
              <div className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] p-6 shadow-sm mb-4">
                <h3 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                  <FiEdit className="w-4 h-4" />
                  Project Details
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Project Name *</label>
                    <input
                      type="text"
                      value={projectName}
                      onChange={e => setProjectName(e.target.value)}
                      placeholder="e.g., Q1 Mobile App Redesign"
                      className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Description</label>
                    <textarea
                      value={projectDescription}
                      onChange={e => setProjectDescription(e.target.value)}
                      placeholder="Brief description of the project scope and goals..."
                      rows={3}
                      className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Gmail Source */}
              <div className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] shadow-sm mb-4 overflow-hidden">
                <button
                  onClick={() => setGmailEnabled(!gmailEnabled)}
                  className="flex items-center justify-between w-full px-6 py-4 text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-8 h-8 rounded-lg flex items-center justify-center transition-colors',
                      gmailEnabled ? 'bg-blue-100' : 'bg-slate-100'
                    )}>
                      <FiMail className={cn('w-4 h-4', gmailEnabled ? 'text-blue-600' : 'text-slate-400')} />
                    </div>
                    <div>
                      <span className="text-sm font-semibold text-slate-900">Gmail</span>
                      <p className="text-xs text-slate-500">Extract requirements from email threads</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {gmailEnabled && <FiCheckCircle className="w-4 h-4 text-emerald-500" />}
                    <div className={cn(
                      'w-10 h-6 rounded-full transition-colors relative',
                      gmailEnabled ? 'bg-slate-900' : 'bg-slate-200'
                    )}>
                      <div className={cn(
                        'absolute top-1 w-4 h-4 bg-white rounded-full transition-transform shadow-sm',
                        gmailEnabled ? 'translate-x-5' : 'translate-x-1'
                      )} />
                    </div>
                  </div>
                </button>
                {gmailEnabled && (
                  <div className="px-6 pb-5 pt-0 space-y-3 border-t border-slate-100">
                    <div className="pt-4">
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Search Query / Keywords</label>
                      <input
                        type="text"
                        value={gmailQuery}
                        onChange={e => setGmailQuery(e.target.value)}
                        placeholder="e.g., project requirements mobile redesign"
                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">From Date</label>
                        <input
                          type="date"
                          value={gmailDateFrom}
                          onChange={e => setGmailDateFrom(e.target.value)}
                          className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">To Date</label>
                        <input
                          type="date"
                          value={gmailDateTo}
                          onChange={e => setGmailDateTo(e.target.value)}
                          className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Slack Source */}
              <div className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] shadow-sm mb-4 overflow-hidden">
                <button
                  onClick={() => setSlackEnabled(!slackEnabled)}
                  className="flex items-center justify-between w-full px-6 py-4 text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-8 h-8 rounded-lg flex items-center justify-center transition-colors',
                      slackEnabled ? 'bg-purple-100' : 'bg-slate-100'
                    )}>
                      <FiHash className={cn('w-4 h-4', slackEnabled ? 'text-purple-600' : 'text-slate-400')} />
                    </div>
                    <div>
                      <span className="text-sm font-semibold text-slate-900">Slack</span>
                      <p className="text-xs text-slate-500">Pull requirements from channel discussions</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {slackEnabled && <FiCheckCircle className="w-4 h-4 text-emerald-500" />}
                    <div className={cn(
                      'w-10 h-6 rounded-full transition-colors relative',
                      slackEnabled ? 'bg-slate-900' : 'bg-slate-200'
                    )}>
                      <div className={cn(
                        'absolute top-1 w-4 h-4 bg-white rounded-full transition-transform shadow-sm',
                        slackEnabled ? 'translate-x-5' : 'translate-x-1'
                      )} />
                    </div>
                  </div>
                </button>
                {slackEnabled && (
                  <div className="px-6 pb-5 pt-0 space-y-3 border-t border-slate-100">
                    <div className="pt-4">
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Add Channels</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={slackChannelInput}
                          onChange={e => setSlackChannelInput(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSlackChannel() } }}
                          placeholder="e.g., #project-planning"
                          className="flex-1 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                        />
                        <button
                          onClick={addSlackChannel}
                          className="px-4 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors"
                        >
                          Add
                        </button>
                      </div>
                      {slackChannels.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {slackChannels.map(ch => (
                            <span key={ch} className="inline-flex items-center gap-1.5 px-3 py-1 bg-purple-50 text-purple-700 rounded-lg text-xs font-medium border border-purple-100">
                              <FiHash className="w-3 h-3" />
                              {ch}
                              <button onClick={() => removeSlackChannel(ch)} className="hover:text-purple-900">
                                <FiX className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">From Date</label>
                        <input
                          type="date"
                          value={slackDateFrom}
                          onChange={e => setSlackDateFrom(e.target.value)}
                          className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">To Date</label>
                        <input
                          type="date"
                          value={slackDateTo}
                          onChange={e => setSlackDateTo(e.target.value)}
                          className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Document Upload Source */}
              <div className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] shadow-sm mb-6 overflow-hidden">
                <button
                  onClick={() => setDocsEnabled(!docsEnabled)}
                  className="flex items-center justify-between w-full px-6 py-4 text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      'w-8 h-8 rounded-lg flex items-center justify-center transition-colors',
                      docsEnabled ? 'bg-amber-100' : 'bg-slate-100'
                    )}>
                      <FiUpload className={cn('w-4 h-4', docsEnabled ? 'text-amber-600' : 'text-slate-400')} />
                    </div>
                    <div>
                      <span className="text-sm font-semibold text-slate-900">Documents</span>
                      <p className="text-xs text-slate-500">Upload PDFs, DOCX, or TXT files</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {docsEnabled && uploadedFiles.length > 0 && <FiCheckCircle className="w-4 h-4 text-emerald-500" />}
                    <div className={cn(
                      'w-10 h-6 rounded-full transition-colors relative',
                      docsEnabled ? 'bg-slate-900' : 'bg-slate-200'
                    )}>
                      <div className={cn(
                        'absolute top-1 w-4 h-4 bg-white rounded-full transition-transform shadow-sm',
                        docsEnabled ? 'translate-x-5' : 'translate-x-1'
                      )} />
                    </div>
                  </div>
                </button>
                {docsEnabled && (
                  <div className="px-6 pb-5 pt-0 border-t border-slate-100">
                    <div className="pt-4">
                      <div
                        onDragOver={e => { e.preventDefault(); setDragging(true) }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={handleFileDrop}
                        onClick={() => fileInputRef.current?.click()}
                        className={cn(
                          'border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all',
                          dragging
                            ? 'border-slate-900 bg-slate-50'
                            : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'
                        )}
                      >
                        <FiUpload className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                        <p className="text-sm text-slate-600 font-medium">
                          {dragging ? 'Drop files here' : 'Click or drag files to upload'}
                        </p>
                        <p className="text-xs text-slate-400 mt-1">PDF, DOCX, TXT accepted</p>
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          accept=".pdf,.doc,.docx,.txt"
                          onChange={handleFileSelect}
                          className="hidden"
                        />
                      </div>
                      {uploadedFiles.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {uploadedFiles.map((file, idx) => (
                            <div key={idx} className="flex items-center gap-3 px-3 py-2 bg-white rounded-lg border border-slate-100">
                              <FiFileText className="w-4 h-4 text-slate-400 flex-shrink-0" />
                              <span className="text-sm text-slate-700 truncate flex-1">{file.name}</span>
                              <span className="text-xs text-slate-400">{(file.size / 1024).toFixed(1)}KB</span>
                              <button
                                onClick={() => removeFile(idx)}
                                className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"
                              >
                                <FiX className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Generate Button */}
              <button
                onClick={handleGenerate}
                disabled={!projectName.trim() || (!gmailEnabled && !slackEnabled && !docsEnabled) || generating}
                className="w-full py-3.5 bg-slate-900 text-white rounded-xl text-sm font-semibold hover:bg-slate-800 transition-colors shadow-md disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {generating ? (
                  <>
                    <FiRefreshCw className="w-4 h-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <HiOutlineDocumentText className="w-4 h-4" />
                    Generate BRD
                  </>
                )}
              </button>
            </div>
          )}

          {/* ─── Review View ────────────────────────────────────────────────── */}
          {currentView === 'review' && brdData && (
            <div>
              {/* Top bar */}
              <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <button
                    onClick={goToDashboard}
                    className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors"
                  >
                    <FiArrowLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
                      {activeProject?.name || 'BRD Review'}
                    </h2>
                    <div className="flex items-center gap-2 mt-0.5">
                      {activeProject && <StatusBadge status={activeProject.status} />}
                      {conflicts.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-medium">
                          <FiAlertTriangle className="w-3 h-3" />
                          {conflicts.length} conflict{conflicts.length !== 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSaveDraft}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <FiSave className="w-4 h-4" />
                    Save Draft
                  </button>
                  <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-white">
                    <button
                      onClick={() => setDownloadFormat('pdf')}
                      className={cn(
                        'px-3 py-2 text-xs font-medium transition-colors',
                        downloadFormat === 'pdf' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                      )}
                    >
                      PDF
                    </button>
                    <button
                      onClick={() => setDownloadFormat('docx')}
                      className={cn(
                        'px-3 py-2 text-xs font-medium transition-colors',
                        downloadFormat === 'docx' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                      )}
                    >
                      DOCX
                    </button>
                  </div>
                  <button
                    onClick={handleDownload}
                    disabled={downloading}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-50"
                  >
                    {downloading ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiDownload className="w-4 h-4" />}
                    Download
                  </button>
                </div>
              </div>

              {/* Two-panel layout */}
              <div className="flex gap-4" style={{ minHeight: 'calc(100vh - 180px)' }}>
                {/* Left: BRD Document */}
                <div className="flex-1 min-w-0" style={{ flexBasis: '65%' }}>
                  <div className="flex gap-3">
                    {/* Mini TOC */}
                    <div className="hidden lg:flex flex-col gap-1 w-10 flex-shrink-0 sticky top-0 pt-2">
                      {BRD_SECTIONS.map(section => {
                        const Icon = section.icon
                        const hasConflict = conflictsBySection[section.key] > 0
                        return (
                          <button
                            key={section.key}
                            onClick={() => scrollToSection(section.key)}
                            title={section.label}
                            className={cn(
                              'relative w-8 h-8 rounded-lg flex items-center justify-center transition-all',
                              activeSection === section.key
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                            )}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {hasConflict && (
                              <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-amber-400 rounded-full border-2 border-white" />
                            )}
                          </button>
                        )
                      })}
                    </div>

                    {/* Sections */}
                    <div className="flex-1 space-y-3">
                      {BRD_SECTIONS.map(section => {
                        const Icon = section.icon
                        const isExpanded = expandedSections.has(section.key)
                        const hasConflict = conflictsBySection[section.key] > 0
                        const sectionData = brdData[section.key]

                        return (
                          <div
                            key={section.key}
                            ref={el => { sectionRefs.current[section.key] = el }}
                            className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] shadow-sm overflow-hidden"
                          >
                            <button
                              onClick={() => { toggleSection(section.key); setActiveSection(section.key) }}
                              className="flex items-center justify-between w-full px-5 py-3.5 text-left hover:bg-slate-50/50 transition-colors"
                            >
                              <div className="flex items-center gap-2.5">
                                <Icon className="w-4 h-4 text-slate-400" />
                                <span className="text-sm font-semibold text-slate-900">{section.label}</span>
                                {hasConflict && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-600 rounded-full text-[10px] font-medium border border-amber-100">
                                    <FiAlertTriangle className="w-2.5 h-2.5" />
                                    {conflictsBySection[section.key]}
                                  </span>
                                )}
                              </div>
                              {isExpanded ? <FiChevronUp className="w-4 h-4 text-slate-400" /> : <FiChevronDown className="w-4 h-4 text-slate-400" />}
                            </button>

                            {isExpanded && (
                              <div className="px-5 pb-5 border-t border-slate-100">
                                <div className="pt-4">
                                  {/* Executive Summary / Sentiment = string */}
                                  {(section.key === 'executive_summary' || section.key === 'stakeholder_sentiment_summary') && (
                                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                                      {typeof sectionData === 'string' ? sectionData : 'No data available.'}
                                    </p>
                                  )}

                                  {/* Business Objectives */}
                                  {section.key === 'business_objectives' && (
                                    <div className="space-y-3">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No objectives extracted.</p>
                                      ) : safeArray(sectionData).map((obj: any, i: number) => (
                                        <div key={i} className="p-3 bg-slate-50 rounded-xl">
                                          <div className="flex items-start gap-2 mb-1">
                                            <FiTarget className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                                            <span className="text-sm font-medium text-slate-900">{obj.objective}</span>
                                          </div>
                                          <p className="text-xs text-slate-600 ml-5.5 mb-2 leading-relaxed">{obj.description}</p>
                                          <div className="ml-5.5">
                                            <CitationBadge citation={obj.source_citations} />
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Stakeholder Analysis */}
                                  {section.key === 'stakeholder_analysis' && (
                                    <div className="space-y-3">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No stakeholders identified.</p>
                                      ) : safeArray(sectionData).map((s: any, i: number) => (
                                        <div key={i} className="p-3 bg-slate-50 rounded-xl">
                                          <div className="flex items-center gap-2 mb-1">
                                            <FiUser className="w-3.5 h-3.5 text-slate-400" />
                                            <span className="text-sm font-medium text-slate-900">{s.stakeholder}</span>
                                            <span className="text-xs text-slate-400">- {s.role}</span>
                                          </div>
                                          <p className="text-xs text-slate-600 ml-5.5 mb-1">{s.concerns}</p>
                                          <span className={cn(
                                            'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ml-5.5',
                                            s.sentiment?.toLowerCase().includes('positive') ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' :
                                            s.sentiment?.toLowerCase().includes('negative') ? 'bg-red-50 text-red-600 border border-red-100' :
                                            'bg-slate-100 text-slate-500 border border-slate-200'
                                          )}>
                                            {s.sentiment}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Functional Requirements */}
                                  {section.key === 'functional_requirements' && (
                                    <div className="overflow-x-auto">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No functional requirements extracted.</p>
                                      ) : (
                                        <table className="w-full text-sm">
                                          <thead>
                                            <tr className="border-b border-slate-200">
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-16">ID</th>
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Requirement</th>
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-20">Priority</th>
                                              <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider w-40">Source</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {safeArray(sectionData).map((req: any, i: number) => (
                                              <tr key={i} className="border-b border-slate-100 last:border-0">
                                                <td className="py-2.5 pr-3 font-mono text-xs text-slate-400">{req.id}</td>
                                                <td className="py-2.5 pr-3 text-slate-700">{req.requirement}</td>
                                                <td className="py-2.5 pr-3">
                                                  <span className={cn(
                                                    'inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium',
                                                    req.priority?.toLowerCase() === 'high' ? 'bg-red-50 text-red-600' :
                                                    req.priority?.toLowerCase() === 'medium' ? 'bg-amber-50 text-amber-600' :
                                                    'bg-slate-100 text-slate-500'
                                                  )}>
                                                    {req.priority}
                                                  </span>
                                                </td>
                                                <td className="py-2.5"><CitationBadge citation={req.source_citations} /></td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>
                                  )}

                                  {/* Non-Functional Requirements */}
                                  {section.key === 'non_functional_requirements' && (
                                    <div className="overflow-x-auto">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No non-functional requirements extracted.</p>
                                      ) : (
                                        <table className="w-full text-sm">
                                          <thead>
                                            <tr className="border-b border-slate-200">
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-16">ID</th>
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Requirement</th>
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-28">Category</th>
                                              <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider w-40">Source</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {safeArray(sectionData).map((req: any, i: number) => (
                                              <tr key={i} className="border-b border-slate-100 last:border-0">
                                                <td className="py-2.5 pr-3 font-mono text-xs text-slate-400">{req.id}</td>
                                                <td className="py-2.5 pr-3 text-slate-700">{req.requirement}</td>
                                                <td className="py-2.5 pr-3">
                                                  <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-600 border border-blue-100">
                                                    {req.category}
                                                  </span>
                                                </td>
                                                <td className="py-2.5"><CitationBadge citation={req.source_citations} /></td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>
                                  )}

                                  {/* Assumptions */}
                                  {section.key === 'assumptions' && (
                                    <div className="space-y-2">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No assumptions identified.</p>
                                      ) : safeArray(sectionData).map((a: any, i: number) => (
                                        <div key={i} className="flex items-start gap-2 p-3 bg-slate-50 rounded-xl">
                                          <FiInfo className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                                          <div className="flex-1">
                                            <p className="text-sm text-slate-700">{a.assumption}</p>
                                            <div className="mt-1.5"><CitationBadge citation={a.source_citations} /></div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Constraints */}
                                  {section.key === 'constraints' && (
                                    <div className="space-y-2">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No constraints identified.</p>
                                      ) : safeArray(sectionData).map((c: any, i: number) => (
                                        <div key={i} className="flex items-start gap-2 p-3 bg-slate-50 rounded-xl">
                                          <FiAlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 flex-shrink-0" />
                                          <div className="flex-1">
                                            <p className="text-sm text-slate-700">{c.constraint}</p>
                                            <div className="mt-1.5"><CitationBadge citation={c.source_citations} /></div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Success Metrics */}
                                  {section.key === 'success_metrics' && (
                                    <div className="space-y-2">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No metrics defined.</p>
                                      ) : safeArray(sectionData).map((m: any, i: number) => (
                                        <div key={i} className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl">
                                          <FiActivity className="w-3.5 h-3.5 text-emerald-500 mt-0.5 flex-shrink-0" />
                                          <div className="flex-1">
                                            <span className="text-sm font-medium text-slate-900">{m.metric}</span>
                                            <p className="text-xs text-slate-500 mt-0.5">Target: {m.target}</p>
                                            <div className="mt-1.5"><CitationBadge citation={m.source_citations} /></div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Timeline */}
                                  {section.key === 'timeline' && (
                                    <div className="space-y-2">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No timeline milestones defined.</p>
                                      ) : safeArray(sectionData).map((t: any, i: number) => (
                                        <div key={i} className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl">
                                          <div className="flex flex-col items-center flex-shrink-0">
                                            <div className="w-3 h-3 rounded-full bg-slate-900 border-2 border-white shadow" />
                                            {i < safeArray(sectionData).length - 1 && <div className="w-0.5 h-8 bg-slate-200 mt-1" />}
                                          </div>
                                          <div className="flex-1">
                                            <span className="text-sm font-medium text-slate-900">{t.milestone}</span>
                                            <p className="text-xs text-slate-500 mt-0.5">{t.target_date}</p>
                                            {t.dependencies && <p className="text-xs text-slate-400 mt-0.5">Dependencies: {t.dependencies}</p>}
                                            <div className="mt-1.5"><CitationBadge citation={t.source_citations} /></div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Traceability Matrix */}
                                  {section.key === 'traceability_matrix' && (
                                    <div className="overflow-x-auto">
                                      {safeArray(sectionData).length === 0 ? (
                                        <p className="text-sm text-slate-400 italic">No traceability data.</p>
                                      ) : (
                                        <table className="w-full text-sm">
                                          <thead>
                                            <tr className="border-b border-slate-200">
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-20">Req ID</th>
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Summary</th>
                                              <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-24">Source Type</th>
                                              <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider w-40">Reference</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {safeArray(sectionData).map((row: any, i: number) => (
                                              <tr key={i} className="border-b border-slate-100 last:border-0">
                                                <td className="py-2.5 pr-3 font-mono text-xs text-slate-400">{row.requirement_id}</td>
                                                <td className="py-2.5 pr-3 text-slate-700">{row.requirement_summary}</td>
                                                <td className="py-2.5 pr-3">
                                                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                                                    {row.source_type?.toLowerCase().includes('email') ? <FiMail className="w-3 h-3" /> :
                                                     row.source_type?.toLowerCase().includes('slack') ? <FiHash className="w-3 h-3" /> :
                                                     <FiFileText className="w-3 h-3" />}
                                                    {row.source_type}
                                                  </span>
                                                </td>
                                                <td className="py-2.5 text-xs text-slate-500 truncate max-w-[160px]">{row.source_reference}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>

                {/* Right: Conflicts & Editor */}
                <div className="w-full lg:w-[35%] flex-shrink-0">
                  <div className="sticky top-0 space-y-4">
                    {/* Tab Switcher */}
                    <div className="flex bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] p-1 shadow-sm">
                      <button
                        onClick={() => setRightTab('conflicts')}
                        className={cn(
                          'flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                          rightTab === 'conflicts' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                        )}
                      >
                        <FiAlertTriangle className="w-3.5 h-3.5" />
                        Conflicts
                        {conflicts.length > 0 && (
                          <span className={cn(
                            'px-1.5 py-0.5 rounded-full text-[10px] font-semibold',
                            rightTab === 'conflicts' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-700'
                          )}>
                            {conflicts.length}
                          </span>
                        )}
                      </button>
                      <button
                        onClick={() => setRightTab('editor')}
                        className={cn(
                          'flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                          rightTab === 'editor' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                        )}
                      >
                        <FiEdit className="w-3.5 h-3.5" />
                        Editor
                      </button>
                    </div>

                    {/* Conflicts Panel */}
                    {rightTab === 'conflicts' && (
                      <div className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] shadow-sm p-4 max-h-[calc(100vh-240px)] overflow-y-auto">
                        {conflicts.length === 0 ? (
                          <div className="text-center py-8">
                            <FiCheckCircle className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                            <p className="text-sm font-medium text-slate-700">No conflicts detected</p>
                            <p className="text-xs text-slate-400 mt-1">All requirements are aligned across sources.</p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {conflicts.map((conflict: any, idx: number) => (
                              <div key={conflict.conflict_id || idx} className="p-4 bg-amber-50/50 rounded-xl border border-amber-100">
                                <div className="flex items-start gap-2 mb-3">
                                  <HiOutlineExclamationTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                                  <div className="flex-1">
                                    <p className="text-sm font-medium text-slate-900">{conflict.description}</p>
                                    <span className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">{conflict.affected_section}</span>
                                  </div>
                                </div>
                                {/* Source A */}
                                <div className="mb-2 p-2.5 bg-white rounded-lg border border-slate-100">
                                  <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Source A: {conflict.source_a}</p>
                                  <p className="text-xs text-slate-600 italic leading-relaxed">&ldquo;{conflict.source_a_excerpt}&rdquo;</p>
                                </div>
                                {/* Source B */}
                                <div className="mb-3 p-2.5 bg-white rounded-lg border border-slate-100">
                                  <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Source B: {conflict.source_b}</p>
                                  <p className="text-xs text-slate-600 italic leading-relaxed">&ldquo;{conflict.source_b_excerpt}&rdquo;</p>
                                </div>
                                {/* Suggested resolution */}
                                {conflict.suggested_resolution && (
                                  <div className="mb-3 p-2.5 bg-blue-50 rounded-lg border border-blue-100">
                                    <p className="text-[10px] font-semibold text-blue-500 uppercase tracking-wider mb-1">Suggested Resolution</p>
                                    <p className="text-xs text-blue-700">{conflict.suggested_resolution}</p>
                                  </div>
                                )}
                                <button
                                  onClick={() => resolveConflict(conflict.conflict_id)}
                                  className="w-full py-2 bg-slate-900 text-white rounded-lg text-xs font-medium hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5"
                                >
                                  <FiCheck className="w-3 h-3" />
                                  Mark as Resolved
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Editor Panel */}
                    {rightTab === 'editor' && (
                      <div className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] shadow-sm p-4">
                        <h4 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
                          <FiEdit className="w-4 h-4 text-slate-400" />
                          Natural Language Editor
                        </h4>
                        <p className="text-xs text-slate-500 mb-3 leading-relaxed">
                          Type an edit command to modify any section of the BRD. Examples: &ldquo;Add GDPR compliance to non-functional requirements&rdquo; or &ldquo;Update the timeline with a Q3 milestone.&rdquo;
                        </p>
                        <div className="space-y-3">
                          <textarea
                            value={editCommand}
                            onChange={e => setEditCommand(e.target.value)}
                            placeholder='e.g., "Add a constraint about GDPR compliance under Non-Functional Requirements"'
                            rows={3}
                            className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 resize-none"
                          />
                          <button
                            onClick={handleApplyEdit}
                            disabled={!editCommand.trim() || editing}
                            className="w-full py-2.5 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                          >
                            {editing ? (
                              <>
                                <FiRefreshCw className="w-3.5 h-3.5 animate-spin" />
                                Applying Edit...
                              </>
                            ) : (
                              <>
                                <FiCheck className="w-3.5 h-3.5" />
                                Apply Edit
                              </>
                            )}
                          </button>
                        </div>

                        {/* Edit History */}
                        {editHistory.length > 0 && (
                          <div className="mt-4 pt-4 border-t border-slate-100">
                            <h5 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Edit History</h5>
                            <div className="space-y-2 max-h-60 overflow-y-auto">
                              {editHistory.map((edit, idx) => (
                                <div key={idx} className="p-2.5 bg-slate-50 rounded-lg">
                                  <p className="text-xs text-slate-700 font-medium">{edit.command}</p>
                                  <p className="text-[10px] text-slate-400 mt-1">{edit.summary}</p>
                                  <p className="text-[10px] text-slate-300 mt-0.5">{formatDate(edit.timestamp)}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Metadata */}
                    {metadata && (
                      <div className="bg-white/75 backdrop-blur-md border border-white/20 rounded-[14px] shadow-sm p-4">
                        <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Generation Summary</h4>
                        <div className="grid grid-cols-3 gap-3">
                          <div className="text-center p-2 bg-slate-50 rounded-lg">
                            <p className="text-lg font-semibold text-slate-900">{metadata.total_sources_analyzed ?? '-'}</p>
                            <p className="text-[10px] text-slate-400">Sources</p>
                          </div>
                          <div className="text-center p-2 bg-slate-50 rounded-lg">
                            <p className="text-lg font-semibold text-slate-900">{metadata.total_requirements_extracted ?? '-'}</p>
                            <p className="text-[10px] text-slate-400">Requirements</p>
                          </div>
                          <div className="text-center p-2 bg-slate-50 rounded-lg">
                            <p className="text-lg font-semibold text-amber-600">{metadata.total_conflicts_detected ?? '-'}</p>
                            <p className="text-[10px] text-slate-400">Conflicts</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
