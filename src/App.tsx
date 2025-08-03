import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { 
  Download, 
  FolderPlus, 
  FileText, 
  Trash2, 
  Copy, 
  Check, 
  Zap, 
  Search, 
  ChevronDown, 
  ChevronRight 
} from 'lucide-react';
import JSZip from 'jszip';

// Define the StructureItem interface
interface StructureItem {
  id: string;
  name: string;
  type: 'folder' | 'file';
  depth: number;
  path: string;
  size: number;
  children: StructureItem[];
  isVisible?: boolean; // Added for virtualization
}

// Enhanced StructureParser with OS-aware command generation
class StructureParser {
  static async parseAsync(text: string, onProgress: (progress: number) => void): Promise<StructureItem[]> {
    return new Promise((resolve) => {
      const lines: string[] = text.split('\n').filter(line => line.trim());
      const structure: StructureItem[] = [];
      const stack: StructureItem[] = []; // Stack of parent items
      const batchSize = 1000;
      let processed = 0;

      const processBatch = () => {
        const endIndex = Math.min(processed + batchSize, lines.length);
        for (let i = processed; i < endIndex; i++) {
          const originalLine = lines[i];
          const line = originalLine.trim();
          if (!line) continue;

          // Calculate depth more accurately
          let depth = 0;
          let cleanLine = originalLine;

          // Count leading spaces and tree characters
          const leadingMatch = originalLine.match(/^(\s*)/);
          const leadingSpaces = leadingMatch ? leadingMatch[1].length : 0;

          // Remove tree drawing characters and calculate depth
          cleanLine = originalLine.replace(/^[\s│├└─┬┤┐┘┌└]*/, '');

          // Calculate depth based on indentation (usually 2 or 4 spaces per level)
          if (leadingSpaces > 0) {
            depth = Math.floor(leadingSpaces / 2); // Assume 2 spaces per level
            if (depth === 0 && leadingSpaces >= 4) {
              depth = Math.floor(leadingSpaces / 4); // Try 4 spaces per level
            }
          }

          // Extract name from tree symbols
          let cleanName = cleanLine
            .replace(/^[─\s]*/, '') // Remove dashes and spaces
            .replace(/^\w+\s+/, '') // Remove potential file size info
            .trim();
          if (!cleanName) continue;

          // Better folder/file detection
          const isFolder = cleanName.endsWith('/') ||
                          cleanName.endsWith('\\') ||
                          // If it doesn't have an extension and isn't a known file type
                          (!cleanName.includes('.') &&
                           !['README', 'LICENSE', 'Dockerfile', 'Makefile', 'Gemfile', 'Rakefile', 'Procfile'].includes(cleanName));

          // Clean the name
          cleanName = cleanName.replace(/[\/\\]$/, ''); // Remove trailing slashes

          // Adjust stack to current depth
          while (stack.length > depth) {
            stack.pop();
          }

          // Build the full path correctly
          const pathParts = stack.map(parent => parent.name);
          pathParts.push(cleanName);
          const fullPath = pathParts.join('/');

          const item: StructureItem = {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            name: cleanName,
            type: isFolder ? 'folder' : 'file',
            depth,
            path: fullPath,
            size: Math.floor(Math.random() * 10000),
            children: [],
          };

          // Add to parent's children or root
          if (depth === 0) {
            structure.push(item);
          } else if (stack.length > 0) {
            const parent = stack[stack.length - 1];
            parent.children.push(item);
          } else {
            structure.push(item);
          }

          // Add to stack if it's a folder for potential children
          if (isFolder) {
            stack[depth] = item;
          }
        }

        processed = endIndex;
        onProgress(processed / lines.length);

        if (processed < lines.length) {
          setTimeout(processBatch, 0);
        } else {
          resolve(structure);
        }
      };

      processBatch();
    });
  }

  static generateCommands(structure: StructureItem[], os: string): string[] {
    const commands: string[] = [];
    const mkdirCmd = os === 'windows' ? 'if not exist mkdir' : 'mkdir -p';
    const touchCmd = os === 'windows' ? 'type nul >' : 'touch';
    const traverse = (items: StructureItem[]) => {
      items.forEach(item => {
        if (item.type === 'folder') {
          commands.push(`${mkdirCmd} "${item.path}"`);
          traverse(item.children);
        } else {
          commands.push(`${touchCmd} "${item.path}"`);
        }
      });
    };
    traverse(structure);
    return commands;
  }
}

// Collapsible Tree Component with Virtualization
const TreeView = ({ items, itemHeight = 40, containerHeight = 384 }: { items: StructureItem[], itemHeight?: number, containerHeight?: number }) => {
  const [expanded, setExpanded] = useState(new Set<string>());
  const [scrollTop, setScrollTop] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const toggleExpand = useCallback((id: string) => {
    setExpanded(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) newSet.delete(id);
      else newSet.add(id);
      return newSet;
    });
  }, []);

  const flattenWithVisibility = useMemo(() => {
    const flatten = (items: StructureItem[], parentExpanded = true): StructureItem[] => {
      let flat: StructureItem[] = [];
      items.forEach(item => {
        const isVisible = parentExpanded;
        flat.push({ ...item, isVisible });
        
        if (item.children && item.children.length > 0 && expanded.has(item.id)) {
          flat = flat.concat(flatten(item.children, isVisible && expanded.has(item.id)));
        }
      });
      return flat;
    };
    return flatten(items);
  }, [items, expanded]);

  const visibleItems = flattenWithVisibility.filter(item => item.isVisible);
  const visibleStart = Math.floor(scrollTop / itemHeight);
  const visibleEnd = Math.min(visibleStart + Math.ceil(containerHeight / itemHeight) + 1, visibleItems.length);
  const renderItems = visibleItems.slice(visibleStart, visibleEnd);
  const totalHeight = visibleItems.length * itemHeight;
  const offsetY = visibleStart * itemHeight;

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = scrollTop;
    }
  }, [scrollTop]);

  return (
    <div
      ref={containerRef}
      className="overflow-auto border border-white/20 rounded-lg"
      style={{ height: containerHeight }}
      onScroll={(e: React.UIEvent<HTMLDivElement>) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div style={{ transform: `translateY(${offsetY}px)` }}>
          {renderItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-3 py-2 px-3 hover:bg-white/5 rounded-lg transition-all group"
              style={{ paddingLeft: `${16 + item.depth * 24}px` }}
            >
              <div className="flex items-center gap-2 flex-1 min-w-0">
                {item.type === 'folder' && item.children && item.children.length > 0 && (
                  <button onClick={() => toggleExpand(item.id)} className="focus:outline-none">
                    {expanded.has(item.id) ? <ChevronDown className="w-4 h-4 text-blue-400" /> : <ChevronRight className="w-4 h-4 text-blue-400" />}
                  </button>
                )}
                {item.type === 'folder' ? <FolderPlus className="w-4 h-4 text-blue-400" /> : <FileText className="w-4 h-4 text-green-400" />}
                <span className={`font-mono text-sm truncate ${item.type === 'folder' ? 'text-blue-300' : 'text-green-300'}`}>
                  {item.name}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity">
                <span>{(item.size / 1024).toFixed(1)} KB</span>
                <span className="font-mono truncate">{item.path}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const App = () => {
  const [input, setInput] = useState<string>('');
  const [parsedStructure, setParsedStructure] = useState<StructureItem[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processingProgress, setProcessingProgress] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterType, setFilterType] = useState<'all' | 'folder' | 'file'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'type' | 'depth' | 'size'>('name');
  const [os, setOs] = useState<'linux' | 'mac' | 'windows'>('linux');
  const [showAllCommands, setShowAllCommands] = useState<boolean>(false);
  const [settings, setSettings] = useState({
    batchSize: 1000,
    enableVirtualization: true,
    showStats: true,
    autoSave: false,
  });

  const templates = {
    enterprise: `src/\n  ├── config/\n  ├── src/\n  │   ├── components/\n  │   │   ├── Button.tsx\n  │   │   └── Modal.tsx\n  │   ├── services/\n  │   ├── utils/\n  ├── docs/\n  ├── tests/`,
    microservices: `services/\n  ├── user-service/\n  │   ├── src/\n  │   ├── Dockerfile\n  ├── payment-service/\n  │   ├── src/\n  │   ├── Dockerfile`,
    monorepo: `packages/\n  ├── app-web/\n  │   ├── src/\n  │   ├── App.tsx\n  ├── app-mobile/\n  │   ├── src/\n  ├── shared/`,
  };

  const filteredStructure = useMemo(() => {
    let filtered: StructureItem[] = [...parsedStructure];
    if (searchQuery) {
      filtered = filtered.filter(item =>
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.path.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    if (filterType !== 'all') {
      filtered = filtered.filter(item => item.type === filterType);
    }
    return filtered.sort((a, b) => {
      switch (sortBy) {
        case 'name': return a.name.localeCompare(b.name);
        case 'type': return a.type.localeCompare(b.type);
        case 'depth': return a.depth - b.depth;
        case 'size': return a.size - b.size;
        default: return 0;
      }
    });
  }, [parsedStructure, searchQuery, filterType, sortBy]);

  const handleParse = useCallback(async () => {
    if (!input.trim()) return;
    setIsProcessing(true);
    setProcessingProgress(0);
    try {
      const parsed = await StructureParser.parseAsync(input, setProcessingProgress);
      setParsedStructure(parsed);
    } catch (error) {
      console.error('Parsing error:', error);
    } finally {
      setIsProcessing(false);
      setProcessingProgress(0);
    }
  }, [input]);

  const handleClear = useCallback(() => {
    setInput('');
    setParsedStructure([]);
    setSearchQuery('');
    setShowAllCommands(false);
  }, []);

  const loadTemplate = useCallback((template: keyof typeof templates) => {
    setInput(templates[template]);
  }, []);

  const generateCommands = useCallback(() => {
    return StructureParser.generateCommands(filteredStructure, os);
  }, [filteredStructure, os]);

  const copyCommands = useCallback(async () => {
    const commands = generateCommands();
    await navigator.clipboard.writeText(commands.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [generateCommands]);

  const downloadZip = useCallback(async () => {
    const zip = new JSZip();
    
    const addToZip = (items: StructureItem[], parentFolder: JSZip) => {
      items.forEach(item => {
        if (item.type === 'folder') {
          const folder = parentFolder.folder(item.name);
          if (folder && item.children && item.children.length > 0) {
            addToZip(item.children, folder);
          }
        } else {
          // Add empty file
          parentFolder.file(item.name, '');
        }
      });
    };
    
    // Start with the first root item as the top-level folder
    if (filteredStructure.length > 0) {
      const rootFolder = zip.folder(filteredStructure[0].name);
      if (rootFolder) {
        addToZip(filteredStructure[0].children, rootFolder);
      }
    }
    
    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rootify-structure-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filteredStructure]);

  const exportData = useCallback(() => {
    const data = {
      structure: filteredStructure,
      metadata: {
        totalItems: parsedStructure.length,
        folders: parsedStructure.filter(i => i.type === 'folder').length,
        files: parsedStructure.filter(i => i.type === 'file').length,
        maxDepth: Math.max(...parsedStructure.map(i => i.depth)) + 1,
        generated: new Date().toISOString(),
      },
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rootify-export-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filteredStructure, parsedStructure]);

  const stats = useMemo(() => ({
    total: parsedStructure.length,
    folders: parsedStructure.filter(item => item.type === 'folder').length,
    files: parsedStructure.filter(item => item.type === 'file').length,
    maxDepth: parsedStructure.length > 0 ? Math.max(...parsedStructure.map(item => item.depth)) + 1 : 0,
    totalSize: parsedStructure.reduce((sum, item) => sum + item.size, 0),
  }), [parsedStructure]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-6">
      <div className="w-full space-y-8">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-6xl font-bold text-white mb-4 bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
            Rootify Pro
          </h1>
          <p className="text-xl text-slate-300">Enterprise-grade structure management</p>
          <div className="flex items-center justify-center gap-4 mt-4">
            <div className="flex items-center gap-2 text-green-400">
              <Zap className="w-4 h-4" />
              <span className="text-sm">High Performance</span>
            </div>
            <div className="flex items-center gap-2 text-blue-400">
              <Zap className="w-4 h-4" />
              <span className="text-sm">Configurable</span>
            </div>
            <div className="flex items-center gap-2 text-purple-400">
              <Search className="w-4 h-4" />
              <span className="text-sm">Advanced Filtering</span>
            </div>
          </div>
        </div>

        {/* Input Section */}
        <section className="bg-white/10 backdrop-blur-lg rounded-2xl p-6 border border-white/20">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-semibold text-white flex items-center gap-2">
              <FolderPlus className="w-6 h-6" />
              Input Structure
            </h2>
            <div className="flex gap-2">
              <button
                onClick={() => loadTemplate('enterprise')}
                className="px-3 py-1 bg-blue-500/20 text-blue-300 rounded-lg hover:bg-blue-500/30 text-sm transition-all"
              >
                Enterprise
              </button>
              <button
                onClick={() => loadTemplate('microservices')}
                className="px-3 py-1 bg-green-500/20 text-green-300 rounded-lg hover:bg-green-500/30 text-sm transition-all"
              >
                Microservices
              </button>
              <button
                onClick={() => loadTemplate('monorepo')}
                className="px-3 py-1 bg-purple-500/20 text-purple-300 rounded-lg hover:bg-purple-500/30 text-sm transition-all"
              >
                Monorepo
              </button>
            </div>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Paste your massive project structure here (e.g., src/\n  ├── components/)"
            className="w-full h-96 bg-black/20 text-white placeholder-gray-400 rounded-xl p-4 border border-white/10 font-mono text-sm resize-none focus:outline-none focus:ring-2 focus:ring-purple-500 transition-all"
          />
          {isProcessing && (
            <div className="mt-4 bg-blue-500/10 border border-blue-500/20 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-blue-300 text-sm">Processing...</span>
                <span className="text-blue-300 text-sm">{Math.round(processingProgress * 100)}%</span>
              </div>
              <div className="w-full bg-blue-900/30 rounded-full h-2">
                <div
                  className="bg-gradient-to-r from-blue-500 to-purple-500 h-2 rounded-full transition-all"
                  style={{ width: `${processingProgress * 100}%` }}
                ></div>
              </div>
            </div>
          )}
          <div className="flex gap-3 mt-4">
            <button
              onClick={handleParse}
              disabled={isProcessing || !input.trim()}
              className="flex-1 bg-gradient-to-r from-purple-600 to-pink-600 text-white py-3 px-6 rounded-xl font-semibold hover:from-purple-700 hover:to-pink-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
              {isProcessing ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
                  Processing...
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  Parse Structure
                </>
              )}
            </button>
            <button
              onClick={handleClear}
              className="px-6 py-3 bg-red-500/20 text-red-300 rounded-xl hover:bg-red-500/30 transition-all"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </section>

        {/* Output Section */}
        <section className="bg-white/10 backdrop-blur-lg rounded-2xl p-6 border border-white/20">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-semibold text-white flex items-center gap-2">
              <FileText className="w-6 h-6" />
              Project Tree
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={os}
                onChange={(e) => setOs(e.target.value as 'linux' | 'mac' | 'windows')}
                className="px-3 py-2 bg-black/20 text-white rounded-lg border border-white/10 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
              >
                <option value="linux">Linux</option>
                <option value="mac">Mac</option>
                <option value="windows">Windows</option>
              </select>
              {parsedStructure.length > 0 && (
                <>
                  <button
                    onClick={exportData}
                    className="flex items-center gap-2 px-3 py-2 bg-blue-500/20 text-blue-300 rounded-lg hover:bg-blue-500/30 transition-all text-sm"
                  >
                    <Download className="w-4 h-4" />
                    Export JSON
                  </button>
                  <button
                    onClick={downloadZip}
                    className="flex items-center gap-2 px-3 py-2 bg-green-500/20 text-green-300 rounded-lg hover:bg-green-500/30 transition-all text-sm"
                  >
                    <Download className="w-4 h-4" />
                    Download Zip
                  </button>
                  <button
                    onClick={copyCommands}
                    className="flex items-center gap-2 px-3 py-2 bg-green-500/20 text-green-300 rounded-lg hover:bg-green-500/30 transition-all text-sm"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Copied!' : 'Copy Commands'}
                  </button>
                </>
              )}
            </div>
          </div>
          {parsedStructure.length > 0 && (
            <div className="mb-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search items..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-black/20 text-white placeholder-gray-400 rounded-lg border border-white/10 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                  />
                </div>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value as 'all' | 'folder' | 'file')}
                  className="px-3 py-2 bg-black/20 text-white rounded-lg border border-white/10 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                >
                  <option value="all">All Items</option>
                  <option value="folder">Folders Only</option>
                  <option value="file">Files Only</option>
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'name' | 'type' | 'depth' | 'size')}
                  className="px-3 py-2 bg-black/20 text-white rounded-lg border border-white/10 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                >
                  <option value="name">Sort by Name</option>
                  <option value="type">Sort by Type</option>
                  <option value="depth">Sort by Depth</option>
                  <option value="size">Sort by Size</option>
                </select>
              </div>
              <div className="text-sm text-gray-400">
                Showing {filteredStructure.length} of {parsedStructure.length} items
              </div>
            </div>
          )}
          <div className="bg-black/20 rounded-xl border border-white/10 overflow-hidden">
            {parsedStructure.length === 0 ? (
              <div className="text-center text-gray-400 mt-20">
                <FolderPlus className="w-16 h-16 mx-auto mb-4 opacity-50" />
                <p>Parsed structure will appear here</p>
                <p className="text-sm mt-2">Ready for massive structures!</p>
              </div>
            ) : (
              <TreeView items={filteredStructure} itemHeight={40} containerHeight={384} />
            )}
          </div>
        </section>

        {/* CLI Commands Section */}
        {parsedStructure.length > 0 && (
          <section className="bg-black/40 backdrop-blur-lg rounded-2xl p-6 border border-white/20">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-semibold text-white flex items-center gap-2">
                <FileText className="w-5 h-5" />
                CLI Commands
              </h3>
              <button
                onClick={() => setShowAllCommands(!showAllCommands)}
                className="px-3 py-1 bg-blue-500/20 text-blue-300 rounded-lg hover:bg-blue-500/30 text-sm transition-all"
              >
                {showAllCommands ? 'Show Less' : 'Show All'}
              </button>
            </div>
            <div className="bg-black/50 rounded-lg p-4 font-mono text-sm text-green-400 max-h-96 overflow-y-auto">
              {generateCommands().slice(0, showAllCommands ? undefined : 10).map((cmd, i) => (
                <div key={i} className="break-all">{cmd}</div>
              ))}
              {!showAllCommands && generateCommands().length > 10 && (
                <div className="text-gray-500">
                  ... and {generateCommands().length - 10} more commands
                </div>
              )}
            </div>
          </section>
        )}

        {/* Stats Section */}
        {settings.showStats && parsedStructure.length > 0 && (
          <section className="bg-white/10 backdrop-blur-lg rounded-2xl p-6 border border-white/20">
            <h3 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5" />
              Performance Analytics
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-blue-400">{stats.total.toLocaleString()}</div>
                <div className="text-blue-300 text-sm">Total Items</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-purple-400">{stats.folders.toLocaleString()}</div>
                <div className="text-purple-300 text-sm">Folders</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-green-400">{stats.files.toLocaleString()}</div>
                <div className="text-green-300 text-sm">Files</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-pink-400">{stats.maxDepth}</div>
                <div className="text-pink-300 text-sm">Max Depth</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-yellow-400">{(stats.totalSize / 1024 / 1024).toFixed(2)} MB</div>
                <div className="text-yellow-300 text-sm">Est. Size</div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default App;