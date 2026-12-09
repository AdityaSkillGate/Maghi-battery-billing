import { Upload } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { parseProductsCsv } from '../../services/productService';

export function ImportProductsModal({ open, onClose, onImport }) {
  const [csvText, setCsvText] = useState('');
  const [error, setError] = useState('');

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCsvText(String(ev.target?.result || ''));
      setError('');
    };
    reader.readAsText(file);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    try {
      const parsed = parseProductsCsv(csvText);
      if (parsed.length === 0) {
        setError('No valid rows found in CSV.');
        return;
      }
      onImport(parsed);
      setCsvText('');
      setError('');
      onClose();
    } catch (err) {
      setError(err.message || 'Could not parse CSV.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import Products (CSV)"
      subtitle="Upload or paste CSV with columns: name, partNumber, category, hsn, purchasePrice, mrp, sellingPrice, gstRate, stock"
    >
      <form onSubmit={handleSubmit} className="stack-md">
        <div className="form-field">
          <label htmlFor="csv-file-input" className="form-label">
            Choose CSV File
          </label>
          <input
            id="csv-file-input"
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="form-control"
          />
        </div>

        <div className="form-field">
          <label htmlFor="csv-text-area" className="form-label">
            Or Paste CSV Content
          </label>
          <textarea
            id="csv-text-area"
            rows={6}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setError('');
            }}
            placeholder={'name,partNumber,category,hsn,purchasePrice,mrp,sellingPrice,gstRate,stock\nSample Relay,1311,Relays & Switches,8536,80,150,120,18,10'}
            className="form-textarea font-mono"
          />
          {error && <span className="form-error-text">{error}</span>}
        </div>

        <div className="modal-form-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="success" icon={Upload} disabled={!csvText.trim()}>
            Import Rows
          </Button>
        </div>
      </form>
    </Modal>
  );
}
