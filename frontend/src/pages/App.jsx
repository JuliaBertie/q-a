import React, { useEffect, useMemo, useState, useRef } from 'react'
import { getContract, incOrDecQuestionScore, decryptQuestionScore } from '../lib/web3'
import { ethers, parseUnits } from 'ethers'

const API = 'http://localhost:4000'

const GAS_LIMITS = {
  approve: 100000n,
  askQuestion: 800000n,
  answerQuestion: 500000n,
  selectBestAnswer: 300000n
}

function useAsync(asyncFn, deps) {
  const [state, setState] = useState({ loading: false, error: null })
  const memoFn = useMemo(() => async (...args) => {
    setState({ loading: true, error: null })
    try {
      const result = await asyncFn(...args)
      setState({ loading: false, error: null })
      return result
    } catch (e) {
      setState({ loading: false, error: e })
      throw e
    }
  }, deps)
  return [state, memoFn]
}

export default function App() {
  const [account, setAccount] = useState('')
  const [questions, setQuestions] = useState([])
  const [askInput, setAskInput] = useState('')
  const [bounty, setBounty] = useState('0')
  const [answerInput, setAnswerInput] = useState('')
  const [selectedQ, setSelectedQ] = useState(null)
  const [error, setError] = useState('')
  const answerSectionRef = useRef(null)
  const [scores, setScores] = useState({})

  const [loadInitState, loadInit] = useAsync(async () => {
    const c = await getContract()
    const provider = await c.runner.provider
    const [acc] = await provider.send('eth_requestAccounts', [])
    setAccount(acc)
    const n = await c.getQuestionsCount()
    const arr = []
    for (let i = 0n; i < n; i++) {
      const [asker, contentCid, bounty, open, bestAnswerId, createdAt] = await c.getQuestion(i)
      const handle = await c.getQuestionScore(i)
      arr.push({ id: Number(i), asker, contentCid, bounty, open, bestAnswerId, createdAt, scoreHandle: handle })
    }
    setQuestions(arr)
  }, [])

  useEffect(() => { loadInit() }, [])

  useEffect(() => {
    if (selectedQ != null && answerSectionRef.current) {
      answerSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [selectedQ])

  const [askState, doAsk] = useAsync(async () => {
    const c = await getContract()
    // 调后端模拟加密 -> 存储 -> 返回 id 作为 contentCid
    const enc = await fetch(`${API}/api/encrypt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: askInput }) }).then(r => r.json())
    const stored = await fetch(`${API}/api/store`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ encryped: enc.encryped }) }).then(r => r.json())
    const cid = stored.id

    const amount = parseUnits((bounty || '0').toString(), 18)
    if (amount > 0n) {
      const owner = await c.runner.getAddress()
      const spender = owner // transferFrom is called with spender = msg.sender
      const currentAllowance = await c.allowance(owner, spender)
      if (currentAllowance < amount) {
        const approve = await c.approve(spender, amount, { gasLimit: GAS_LIMITS.approve })
        await approve.wait()
      }
      const balance = await c.balanceOf(owner)
      if (balance < amount) {
        throw new Error('Insufficient token balance for bounty')
      }
    }
    const tx = await c.askQuestion(cid, amount, { gasLimit: GAS_LIMITS.askQuestion })
    await tx.wait()
    setAskInput('')
    setBounty('0')
    await loadInit()
  }, [askInput, bounty])

  const [answerState, doAnswer] = useAsync(async (qid) => {
    const c = await getContract()
    const enc = await fetch(`${API}/api/encrypt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: answerInput }) }).then(r => r.json())
    const stored = await fetch(`${API}/api/store`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ encryped: enc.encryped }) }).then(r => r.json())
    const cid = stored.id
    const tx = await c.answerQuestion(qid, cid, { gasLimit: GAS_LIMITS.answerQuestion })
    await tx.wait()
    setAnswerInput('')
    await loadInit()
  }, [answerInput])

  const [selectState, doSelect] = useAsync(async (qid, aid) => {
    const c = await getContract()
    const tx = await c.selectBestAnswer(qid, aid, { gasLimit: GAS_LIMITS.selectBestAnswer })
    await tx.wait()
    await loadInit()
  }, [])

  return (
    <div className="app-container">
      {/* Header */}
      <header className="header">
        <h1><i className="fas fa-comments"></i> QAA Platform</h1>
        <p className="subtitle">Decentralized Knowledge Sharing Platform</p>
        <div className="wallet-info">
          <i className="fas fa-wallet"></i>
          <span>Wallet: {account || 'Not Connected'}</span>
        </div>
      </header>

      {/* Error Display */}
      {(loadInitState.error || askState.error || answerState.error || selectState.error) && (
        <div className="card" style={{ background: 'linear-gradient(135deg, #dc3545 0%, #c82333 100%)', color: 'white' }}>
          <h2><i className="fas fa-exclamation-triangle"></i> Error</h2>
          <p>{(loadInitState.error || askState.error || answerState.error || selectState.error)?.message || 'An error occurred'}</p>
          <button 
            className="btn btn-secondary" 
            onClick={() => {
              setError('')
              loadInit()
            }}
          >
            <i className="fas fa-redo"></i>
            Try Again
          </button>
        </div>
      )}

      {/* Ask Question Section */}
      <section className="card">
        <h2><i className="fas fa-question-circle"></i> Ask a Question</h2>
        <div className="form-group">
          <div className="form-row">
            <div className="input-group">
              <label>Question Content</label>
              <textarea 
                className="textarea-field" 
                placeholder="Enter your question here..." 
                value={askInput} 
                onChange={e => setAskInput(e.target.value)}
              />
            </div>
          </div>
          <div className="form-row">
            <div className="input-group">
              <label>Bounty Amount (Tokens)</label>
              <input 
                className="input-field" 
                type="number" 
                placeholder="0" 
                value={bounty} 
                onChange={e => setBounty(e.target.value)}
              />
            </div>
            <button 
              className="btn btn-primary" 
              onClick={doAsk} 
              disabled={askState.loading || !askInput.trim()}
            >
              {askState.loading ? (
                <>
                  <div className="spinner"></div>
                  Publishing...
                </>
              ) : (
                <>
                  <i className="fas fa-paper-plane"></i>
                  Publish Question
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Questions List */}
      <section className="card">
        <h2><i className="fas fa-list"></i> Questions ({questions.length})</h2>
        {loadInitState.loading ? (
          <div className="loading">
            <div className="spinner"></div>
            Loading questions...
          </div>
        ) : questions.length === 0 ? (
          <div className="empty-state">
            <i className="fas fa-inbox"></i>
            <h3>No Questions Yet</h3>
            <p>Be the first to ask a question on this platform!</p>
          </div>
        ) : (
          <div>
            {questions.map(q => (
              <QuestionCard key={q.id} q={q} account={account} setSelectedQ={setSelectedQ} onAnswer={doAnswer} onSelectBest={doSelect} scores={scores} setScores={setScores} />
            ))}
          </div>
        )}
      </section>

      {/* Answer Modal */}
      {selectedQ != null && (
        <section className="card" ref={answerSectionRef} id="answer-section">
          <h2><i className="fas fa-reply"></i> Answer Question #{selectedQ}</h2>
          <div className="form-group">
            <div className="form-row">
              <div className="input-group">
                <label>Your Answer</label>
                <textarea 
                  className="textarea-field" 
                  placeholder="Enter your answer here..." 
                  value={answerInput} 
                  onChange={e => setAnswerInput(e.target.value)}
                />
              </div>
            </div>
            <div className="form-row">
              <button 
                className="btn btn-success" 
                onClick={() => doAnswer(selectedQ)} 
                disabled={answerState.loading || !answerInput.trim()}
              >
                {answerState.loading ? (
                  <>
                    <div className="spinner"></div>
                    Submitting...
                  </>
                ) : (
                  <>
                    <i className="fas fa-check"></i>
                    Submit Answer
                  </>
                )}
              </button>
              <button 
                className="btn btn-secondary" 
                onClick={() => setSelectedQ(null)}
              >
                <i className="fas fa-times"></i>
                Cancel
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

function QuestionCard({ q, account, setSelectedQ, onAnswer, onSelectBest, scores, setScores }) {
  const [answers, setAnswers] = useState([])
  const [showDecrypted, setShowDecrypted] = useState(false)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [aidList, setAidList] = useState([])
  const [scoreClear, setScoreClear] = useState(undefined)

  useEffect(() => {
    (async () => {
      const c = await getContract()
      const ids = await c.getAnswerIds(q.id)
      setAidList(ids.map(Number))
    })()
  }, [q.id])

  const toggleDecrypt = async () => {
    if (showDecrypted) { setShowDecrypted(false); return }
    setLoading(true)
    try {
      const enc = await fetch(`${API}/api/content/${q.contentCid}`).then(r => r.json())
      const dec = await fetch(`${API}/api/decrypt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ encryped: enc.encryped }) }).then(r => r.json())
      setContent(dec.content)
      setShowDecrypted(true)
    } finally {
      setLoading(false)
    }
  }

  const refreshScore = async () => {
    if (!q.scoreHandle) return
    try {
      if (q.scoreHandle === ethers.ZeroHash) {
        setScoreClear(0n)
        setScores(prev => ({ ...prev, [q.id]: 0n }))
        return
      }
      const clear = await decryptQuestionScore(q.scoreHandle)
      setScoreClear(clear)
      setScores(prev => ({ ...prev, [q.id]: clear }))
    } catch {}
  }

  useEffect(() => { refreshScore() }, [q.scoreHandle])

  const changeScore = async (delta) => {
    await incOrDecQuestionScore(q.id, delta)
    await new Promise(r => setTimeout(r, 500))
    const c = await getContract()
    const handle = await c.getQuestionScore(q.id)
    q.scoreHandle = handle
    await refreshScore()
  }

  return (
    <div className="question-card">
      <div className="question-header">
        <div className="question-id">
          <i className="fas fa-hashtag"></i> Question #{q.id}
        </div>
        <div className={`question-status ${q.open ? 'status-open' : 'status-closed'}`}>
          {q.open ? 'Open' : 'Closed'}
        </div>
      </div>
      
      <div className="question-meta">
        <div className="meta-item">
          <i className="fas fa-user"></i>
          <span>Asked by: {q.asker.slice(0, 6)}...{q.asker.slice(-4)}</span>
        </div>
        <div className="meta-item">
          <i className="fas fa-clock"></i>
          <span>Created: {new Date(Number(q.createdAt) * 1000).toLocaleDateString()}</span>
        </div>
        {(q.bounty > 0n) && (
          <div className="bounty-display">
            <i className="fas fa-coins"></i>
            {String(q.bounty)} tokens
          </div>
        )}
        <div className="meta-item">
          <i className="fas fa-chart-line"></i>
          <span>Score: {scoreClear == null ? '—' : String(scoreClear)}</span>
        </div>
      </div>

      <div className="question-content">
        {showDecrypted ? (
          <div>{content}</div>
        ) : (
          <div className="encrypted-content">
            <i className="fas fa-lock"></i> encrypted({q.contentCid})
          </div>
        )}
      </div>

      <div className="question-actions">
        <button 
          className="btn btn-secondary btn-sm" 
          onClick={toggleDecrypt} 
          disabled={loading}
        >
          {loading ? (
            <>
              <div className="spinner"></div>
              Loading...
            </>
          ) : showDecrypted ? (
            <>
              <i className="fas fa-eye-slash"></i>
              Hide Content
            </>
          ) : (
            <>
              <i className="fas fa-unlock"></i>
              Decrypt & View
            </>
          )}
        </button>
        
        {q.open && (
          <button 
            className="btn btn-primary btn-sm" 
            onClick={() => setSelectedQ(q.id)}
          >
            <i className="fas fa-reply"></i>
            Write Answer
          </button>
        )}

        <button className="btn btn-secondary btn-sm" onClick={() => changeScore(1)}>
          <i className="fas fa-plus"></i>
          Upvote (FHE)
        </button>
        <button className="btn btn-secondary btn-sm" onClick={() => changeScore(-1)}>
          <i className="fas fa-minus"></i>
          Downvote (FHE)
        </button>
      </div>

      <div className="answers-section">
        <AnswersList qid={q.id} aidList={aidList} onSelectBest={onSelectBest} qOpen={q.open} qAsker={q.asker} account={account} />
      </div>
    </div>
  )
}

function AnswersList({ qid, aidList, onSelectBest, qOpen, qAsker, account }) {
  const [items, setItems] = useState([])
  const [decStates, setDecStates] = useState({})

  useEffect(() => {
    (async () => {
      const c = await getContract()
      const arr = []
      for (const aid of aidList) {
        const [responder, questionId, contentCid, createdAt] = await c.getAnswer(aid)
        arr.push({ aid, responder, questionId: Number(questionId), contentCid, createdAt })
      }
      setItems(arr)
    })()
  }, [aidList])

  const handleDecrypt = async (aid, cid) => {
    const enc = await fetch(`${API}/api/content/${cid}`).then(r => r.json())
    const dec = await fetch(`${API}/api/decrypt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ encryped: enc.encryped }) }).then(r => r.json())
    setDecStates(prev => ({ ...prev, [aid]: dec.content }))
  }

  return (
    <div>
      <div className="answers-header">
        <i className="fas fa-comments"></i>
        <span>Answers ({items.length})</span>
      </div>
      
      {items.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-comment-slash"></i>
          <h3>No Answers Yet</h3>
          <p>Be the first to answer this question!</p>
        </div>
      ) : (
        items.map(a => (
          <div key={a.aid} className="answer-item">
            <div className="answer-header">
              <div className="answer-author">
                <i className="fas fa-user-circle"></i>
                <span>{a.responder.slice(0, 6)}...{a.responder.slice(-4)}</span>
              </div>
              <div className="meta-item">
                <i className="fas fa-clock"></i>
                <span>{new Date(Number(a.createdAt) * 1000).toLocaleDateString()}</span>
              </div>
            </div>
            
            <div className="answer-content">
              {decStates[a.aid] ? (
                <div>{decStates[a.aid]}</div>
              ) : (
                <div className="encrypted-content">
                  <i className="fas fa-lock"></i> encrypted({a.contentCid})
                </div>
              )}
            </div>
            
            <div className="answer-actions">
              {!decStates[a.aid] && (
                <button 
                  className="btn btn-secondary btn-sm" 
                  onClick={() => handleDecrypt(a.aid, a.contentCid)}
                >
                  <i className="fas fa-unlock"></i>
                  Decrypt & View
                </button>
              )}
              
              {qOpen && ((qAsker || '').toLowerCase() === (account || '').toLowerCase()) && (
                <button 
                  className="btn btn-warning btn-sm" 
                  onClick={() => onSelectBest(qid, a.aid)}
                >
                  <i className="fas fa-star"></i>
                  Select as Best Answer
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  )
}


