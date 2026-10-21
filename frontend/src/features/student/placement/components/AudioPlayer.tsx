import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from '@/shared/utils/toast'
import { Headphones, Loader2 } from 'lucide-react'
import { placementApi } from '../api/placementApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { cn } from '@/shared/utils/cn'

interface AudioPlayerProps {
  questionId: number
  attemptId: number
  allowedPlays: number
}

/**
 * Listening stimulus player. The audio URL is minted per attempt (short-lived)
 * and never persisted. Play count is a UX-level guard (0 = unlimited).
 */
export function AudioPlayer({ questionId, attemptId, allowedPlays }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [plays, setPlays] = useState(0)

  const urlMutation = useMutation({
    mutationFn: () => placementApi.getQuestionAudio(questionId, attemptId),
    onSuccess: (data) => {
      setUrl(data.url)
      // Autoplay after load so one tap = one play.
      requestAnimationFrame(() => audioRef.current?.play().catch(() => undefined))
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Failed to load audio.'))
    },
  })

  const limitReached = allowedPlays > 0 && plays >= allowedPlays

  const handlePlay = () => {
    if (limitReached) return
    if (url) {
      setPlays((p) => p + 1)
      audioRef.current?.play().catch(() => undefined)
      return
    }
    setPlays((p) => p + 1)
    urlMutation.mutate()
  }

  return (
    <div
      className={cn(
        'rounded-xl border p-3 flex items-center gap-3',
        limitReached ? 'border-slate-200 bg-slate-50' : 'border-sky-200 bg-sky-50/60'
      )}
    >
      <button
        type="button"
        onClick={handlePlay}
        disabled={limitReached || urlMutation.isPending}
        className={cn(
          'shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-all',
          limitReached
            ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
            : 'bg-sky-600 hover:bg-sky-700 text-white'
        )}
        title={limitReached ? 'Play limit reached' : 'Listen to audio clip'}
      >
        {urlMutation.isPending ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <Headphones className="w-5 h-5" />
        )}
      </button>
      <div className="flex-1 min-w-0 text-xs text-slate-600">
        {limitReached ? (
          <span>Reached {allowedPlays} play limit for this question.</span>
        ) : allowedPlays > 0 ? (
          <span>
            Click to listen (<strong>{allowedPlays - plays}</strong>/{allowedPlays} plays remaining).
            Listen carefully before choosing your answer.
          </span>
        ) : (
          <span>Click to listen to audio clip (unlimited plays).</span>
        )}
      </div>
      {url && (
        <audio
          ref={audioRef}
          src={url}
          preload="auto"
          className="hidden"
        />
      )}
    </div>
  )
}
