import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface ServiceData {
  id: string;
  name: string;
  population: number;
  demand: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  encryptedValueHandle: string;
}

interface ServiceStats {
  total: number;
  verified: number;
  avgPopulation: number;
  avgDemand: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState<ServiceData[]>([]);
  const [filteredServices, setFilteredServices] = useState<ServiceData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingService, setCreatingService] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newServiceData, setNewServiceData] = useState({ 
    name: "", 
    population: "", 
    demand: "", 
    description: "" 
  });
  const [selectedService, setSelectedService] = useState<ServiceData | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterVerified, setFilterVerified] = useState(false);
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [serviceStats, setServiceStats] = useState<ServiceStats>({
    total: 0,
    verified: 0,
    avgPopulation: 0,
    avgDemand: 0
  });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        console.log('Initializing FHEVM after wallet connection...');
        await initialize();
        console.log('FHEVM initialized successfully');
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  useEffect(() => {
    let filtered = [...services];
    if (searchTerm) {
      filtered = filtered.filter(service => 
        service.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        service.description.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    if (filterVerified) {
      filtered = filtered.filter(service => service.isVerified);
    }
    setFilteredServices(filtered);
  }, [services, searchTerm, filterVerified]);

  useEffect(() => {
    if (services.length > 0) {
      const total = services.length;
      const verified = services.filter(s => s.isVerified).length;
      const avgPopulation = services.reduce((sum, s) => sum + s.population, 0) / total;
      const avgDemand = services.reduce((sum, s) => sum + s.demand, 0) / total;
      
      setServiceStats({
        total,
        verified,
        avgPopulation,
        avgDemand
      });
    }
  }, [services]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setServices([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const servicesList: ServiceData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          servicesList.push({
            id: businessId,
            name: businessData.name,
            population: Number(businessData.publicValue1) || 0,
            demand: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            encryptedValueHandle: ""
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setServices(servicesList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setServices([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createService = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingService(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating service with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const population = parseInt(newServiceData.population) || 0;
      const businessId = `service-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, population);
      
      const tx = await contract.createBusinessData(
        businessId,
        newServiceData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        population,
        parseInt(newServiceData.demand) || 0,
        newServiceData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setUserHistory(prev => [`Created service: ${newServiceData.name}`, ...prev.slice(0, 9)]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Service created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewServiceData({ name: "", population: "", demand: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingService(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      setUserHistory(prev => [`Decrypted service: ${businessId}`, ...prev.slice(0, 9)]);
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (e) {
      console.error('Failed to check availability:', e);
    }
  };

  const renderStats = () => {
    return (
      <div className="stats-container">
        <div className="stat-card">
          <div className="stat-icon">📊</div>
          <div className="stat-content">
            <h3>Total Services</h3>
            <div className="stat-value">{serviceStats.total}</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">✅</div>
          <div className="stat-content">
            <h3>Verified</h3>
            <div className="stat-value">{serviceStats.verified}</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">👥</div>
          <div className="stat-content">
            <h3>Avg Population</h3>
            <div className="stat-value">{serviceStats.avgPopulation.toFixed(1)}</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">📈</div>
          <div className="stat-content">
            <h3>Avg Demand</h3>
            <div className="stat-value">{serviceStats.avgDemand.toFixed(1)}</div>
          </div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    if (services.length === 0) return null;
    
    const maxPopulation = Math.max(...services.map(s => s.population), 1);
    const maxDemand = Math.max(...services.map(s => s.demand), 1);
    
    return (
      <div className="chart-container">
        <h3>Service Distribution Analysis</h3>
        <div className="chart-bars">
          {services.slice(0, 5).map((service, index) => (
            <div key={service.id} className="chart-bar-group">
              <div className="chart-bar-label">{service.name.substring(0, 10)}...</div>
              <div className="chart-bars-row">
                <div className="chart-bar-wrapper">
                  <div 
                    className="chart-bar population-bar" 
                    style={{ width: `${(service.population / maxPopulation) * 100}%` }}
                  >
                    <span className="bar-value">{service.population}</span>
                  </div>
                  <div className="bar-label">Population</div>
                </div>
                <div className="chart-bar-wrapper">
                  <div 
                    className="chart-bar demand-bar" 
                    style={{ width: `${(service.demand / maxDemand) * 100}%` }}
                  >
                    <span className="bar-value">{service.demand}</span>
                  </div>
                  <div className="bar-label">Demand</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted services...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo-section">
          <h1>PublicServiceOptimize</h1>
          <p>FHE-Encrypted Service Analysis</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability} 
            className="availability-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + Add Service
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE and enable encryption/decryption
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>To perform this action, you need to:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Your Wallet</h4>
                    <p>Connect wallet using top right button</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE SDK</h4>
                    <p>FHEVM will auto-initialize after connection</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Start Interacting</h4>
                    <p>Create services or decrypt data</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content">
        <div className="left-panel">
          <div className="panel-section">
            <h2>Service Analytics</h2>
            {renderStats()}
          </div>
          
          <div className="panel-section">
            <h2>Demand Analysis</h2>
            {renderChart()}
          </div>
          
          <div className="panel-section">
            <h2>User History</h2>
            <div className="history-list">
              {userHistory.length === 0 ? (
                <p className="empty-history">No recent activity</p>
              ) : (
                userHistory.map((item, index) => (
                  <div key={index} className="history-item">
                    <span className="history-icon">📝</span>
                    <span className="history-text">{item}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        
        <div className="right-panel">
          <div className="panel-header">
            <h2>Public Services</h2>
            <div className="header-controls">
              <div className="search-box">
                <input
                  type="text"
                  placeholder="Search services..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="search-input"
                />
                <span className="search-icon">🔍</span>
              </div>
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="filter-controls">
            <label className="filter-toggle">
              <input
                type="checkbox"
                checked={filterVerified}
                onChange={(e) => setFilterVerified(e.target.checked)}
              />
              <span>Show Verified Only</span>
            </label>
            <div className="filter-info">
              Showing {filteredServices.length} of {services.length} services
            </div>
          </div>
          
          {!isConnected && (
            <div className="view-only-notice">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only Mode</h4>
                <p>Connect wallet to enable:</p>
                <ul>
                  <li>• Create services with FHE encryption</li>
                  <li>• Decrypt and verify on-chain data</li>
                  <li>• Full interactive analysis</li>
                </ul>
              </div>
            </div>
          )}
          
          <div className="services-list">
            {filteredServices.length === 0 ? (
              <div className="no-services">
                <p>No services found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  {!isConnected ? "Connect Wallet to Create" : "Create First Service"}
                </button>
              </div>
            ) : filteredServices.map((service, index) => (
              <div 
                className={`service-item ${selectedService?.id === service.id ? "selected" : ""} ${service.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedService(service)}
              >
                <div className="service-title">{service.name}</div>
                <div className="service-meta">
                  <span>Population: {service.population}</span>
                  <span>Demand: {service.demand}</span>
                  <span>Created: {new Date(service.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="service-status">
                  Status: {service.isVerified ? "✅ Verified" : "🔓 Ready for Verification"}
                  {service.isVerified && service.decryptedValue && (
                    <span className="verified-amount">Decrypted: {service.decryptedValue}</span>
                  )}
                </div>
                <div className="service-creator">Creator: {service.creator.substring(0, 6)}...{service.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateService 
          onSubmit={createService} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingService} 
          serviceData={newServiceData} 
          setServiceData={setNewServiceData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedService && (
        <ServiceDetailModal 
          service={selectedService} 
          onClose={() => { 
            setSelectedService(null); 
            setDecryptedData(null); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedService.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateService: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  serviceData: any;
  setServiceData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, serviceData, setServiceData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'population' || name === 'demand') {
      const intValue = value.replace(/[^\d]/g, '');
      setServiceData({ ...serviceData, [name]: intValue });
    } else {
      setServiceData({ ...serviceData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-service-modal">
        <div className="modal-header">
          <h2>New Public Service</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Population data encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Service Name *</label>
            <input 
              type="text" 
              name="name" 
              value={serviceData.name} 
              onChange={handleChange} 
              placeholder="Enter service name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Population (Integer only) *</label>
            <input 
              type="number" 
              name="population" 
              value={serviceData.population} 
              onChange={handleChange} 
              placeholder="Enter population..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Demand Score (1-100) *</label>
            <input 
              type="number" 
              min="1" 
              max="100" 
              name="demand" 
              value={serviceData.demand} 
              onChange={handleChange} 
              placeholder="Enter demand score..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>

          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={serviceData.description} 
              onChange={handleChange} 
              placeholder="Enter service description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !serviceData.name || !serviceData.population || !serviceData.demand || !serviceData.description} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Service"}
          </button>
        </div>
      </div>
    </div>
  );
};

const ServiceDetailModal: React.FC<{
  service: ServiceData;
  onClose: () => void;
  decryptedData: number | null;
  setDecryptedData: (value: number | null) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ service, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) return;
    if (!isFhevmInitialized) return;
    if (decryptedData !== null) { 
      setDecryptedData(null); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="service-detail-modal">
        <div className="modal-header">
          <h2>Service Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="service-info">
            <div className="info-item">
              <span>Service Name:</span>
              <strong>{service.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{service.creator.substring(0, 6)}...{service.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Created:</span>
              <strong>{new Date(service.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Demand Score:</span>
              <strong>{service.demand}/100</strong>
            </div>
            <div className="info-item description">
              <span>Description:</span>
              <p>{service.description}</p>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Population Data</h3>
            
            <div className="data-row">
              <div className="data-label">Population Value:</div>
              <div className="data-value">
                {service.isVerified && service.decryptedValue ? 
                  `${service.decryptedValue} (Verified)` : 
                  decryptedData !== null ? 
                  `${decryptedData} (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(service.isVerified || decryptedData !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Decrypting..."
                  ) : service.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData !== null ? (
                    "🔄 Re-decrypt"
                  ) : (
                    "🔓 Decrypt"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Decryption Process</strong>
                <p>Data encrypted on-chain. Click "Decrypt" for offline decryption and on-chain verification.</p>
                {!isConnected && (
                  <p className="fhe-warning">⚠️ Wallet connection required</p>
                )}
              </div>
            </div>
          </div>
          
          {(service.isVerified || decryptedData !== null) && (
            <div className="analysis-section">
              <h3>Service Analysis</h3>
              <div className="analysis-grid">
                <div className="analysis-item">
                  <div className="analysis-label">Population Density</div>
                  <div className="analysis-value">
                    {service.isVerified ? 
                      `${service.decryptedValue}` : 
                      `${decryptedData}`
                    }
                  </div>
                </div>
                <div className="analysis-item">
                  <div className="analysis-label">Demand Score</div>
                  <div className="analysis-value">{service.demand}/100</div>
                </div>
                <div className="analysis-item">
                  <div className="analysis-label">Service Priority</div>
                  <div className="analysis-value">
                    {service.isVerified ? 
                      Math.round((service.decryptedValue! + service.demand) / 2) : 
                      Math.round((decryptedData! + service.demand) / 2)
                    }
                  </div>
                </div>
                <div className="analysis-item">
                  <div className="analysis-label">Optimization Score</div>
                  <div className="analysis-value">
                    {service.isVerified ? 
                      Math.round((service.decryptedValue! * 0.7 + service.demand * 0.3)) : 
                      Math.round((decryptedData! * 0.7 + service.demand * 0.3))
                    }%
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!service.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Decrypting..." : "Decrypt & Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;