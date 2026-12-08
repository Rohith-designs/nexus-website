import React, { useEffect, useState } from 'react';
import { X, Send, ShieldAlert, Ban, Phone, MapPin, User } from 'lucide-react';
import { api } from '../api.js';

export function ChatModal({ chatId, currentUser, onClose, onReport, onBlock, onToast }) {
  const [chat, setChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function loadChat() {
    if (!chatId) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.getChat(chatId);
      setChat(data.chat);
      setMessages(data.messages);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!chatId) return undefined;
    loadChat();
    const unsubscribe = api.subscribeToChatMessages(chatId, (newMsg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === newMsg.id)) return prev;
        return [
          ...prev,
          {
            ...newMsg,
            sender_username:
              newMsg.sender_id === currentUser.id
                ? currentUser.username
                : chat?.peer_username || 'Neighbor',
          },
        ];
      });
    });
    return unsubscribe;
  }, [chatId]);

  if (!chatId) return null;

  async function handleSend(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const data = await api.sendMessage(chatId, text.trim());
      setMessages((prev) => [...prev, data.message]);
      setText('');
    } catch (err) {
      onToast(err.message, 'error');
      await loadChat();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h3>{chat ? `Chat with ${chat.peer_username}` : 'Private Chat'}</h3>
            {chat && (
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                {chat.post_title} • {chat.general_area}
              </div>
            )}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {loading && <p className="muted">Loading conversation...</p>}
        {error && <div className="alert alert-error">{error}</div>}

        {chat && (
          <div className="form-stack">
            {chat.blocked ? (
              <div className="alert alert-error">
                Messaging and private contact details are disabled because one of you has blocked
                the other.
              </div>
            ) : chat.peer_contact ? (
              <div className="contact-box">
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  Shared Contact Details ({chat.peer_username})
                </div>
                <div className="form-stack" style={{ gap: 4 }}>
                  <div className="row-wrap">
                    <User size={14} />
                    <span>Name: {chat.peer_contact.name || 'Not added yet'}</span>
                  </div>
                  <div className="row-wrap">
                    <Phone size={14} />
                    <span>Phone: {chat.peer_contact.phone || 'Not added yet'}</span>
                  </div>
                  <div className="row-wrap">
                    <MapPin size={14} />
                    <span>Full Address: {chat.peer_contact.full_address || 'Not added yet'}</span>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="chat-messages">
              {messages.length === 0 ? (
                <div className="muted" style={{ textAlign: 'center', padding: '16px 8px' }}>
                  No messages yet. Coordinate pickup or exchange details here.
                </div>
              ) : (
                messages.map((m) => {
                  const mine = m.sender_id === currentUser.id;
                  return (
                    <div key={m.id} className={`msg-bubble ${mine ? 'mine' : ''}`}>
                      <div className="msg-meta">{mine ? 'You' : m.sender_username}</div>
                      <div>{m.body}</div>
                    </div>
                  );
                })
              )}
            </div>

            {chat.can_message && (
              <form className="row-wrap" onSubmit={handleSend}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Write a message..."
                  aria-label="Message text"
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={sending || !text.trim()}
                >
                  <Send size={16} />
                  <span>Send</span>
                </button>
              </form>
            )}

            <div className="row-between" style={{ paddingTop: 4 }}>
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onReport({
                      userId: chat.peer_id,
                      username: chat.peer_username,
                      postId: chat.post_id,
                      requestId: chat.request_id,
                    })
                  }
                >
                  <ShieldAlert size={15} />
                  <span>Report</span>
                </button>
                {!chat.blocked_by_me && (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() =>
                      onBlock({
                        userId: chat.peer_id,
                        username: chat.peer_username,
                        onDone: loadChat,
                      })
                    }
                  >
                    <Ban size={15} />
                    <span>Block</span>
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
