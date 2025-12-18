// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, euint64, externalEuint32, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PublicServiceOptimizeFHE is ZamaEthereumConfig {

    struct RegionData {
        string regionName;
        euint32 encryptedPopulation;
        euint32 encryptedDemandIndex;
        euint64 encryptedCapacityScore;
        uint256 areaSize;
        uint256 serviceUnits;
        address submitter;
        uint256 createdAt;
        bool populationDecrypted;
        bool demandDecrypted;
        bool capacityDecrypted;
        uint32 clearPopulation;
        uint32 clearDemandIndex;
        uint64 clearCapacityScore;
    }

    struct OptimizationResult {
        euint64 encryptedScore;
        bool decrypted;
        uint64 clearScore;
        uint256 computedAt;
    }

    mapping(bytes32 => RegionData) private regions;
    mapping(bytes32 => OptimizationResult) private results;
    bytes32[] private regionKeys;

    event RegionRegistered(bytes32 indexed regionKey, address indexed submitter);
    event PopulationVerified(bytes32 indexed regionKey, uint32 value);
    event DemandVerified(bytes32 indexed regionKey, uint32 value);
    event CapacityVerified(bytes32 indexed regionKey, uint64 value);
    event OptimizationStored(bytes32 indexed regionKey);

    constructor() ZamaEthereumConfig() {}

    function registerRegion(
        bytes32 regionKey,
        string calldata regionName,
        externalEuint32 encryptedPopulation,
        bytes calldata populationProof,
        externalEuint32 encryptedDemandIndex,
        bytes calldata demandProof,
        externalEuint64 encryptedCapacityScore,
        bytes calldata capacityProof,
        uint256 areaSize,
        uint256 serviceUnits
    ) external {
        require(regions[regionKey].createdAt == 0, "Region exists");

        euint32 pop = FHE.fromExternal(encryptedPopulation, populationProof);
        euint32 dem = FHE.fromExternal(encryptedDemandIndex, demandProof);
        euint64 cap = FHE.fromExternal(encryptedCapacityScore, capacityProof);

        require(FHE.isInitialized(pop), "Invalid population");
        require(FHE.isInitialized(dem), "Invalid demand");
        require(FHE.isInitialized(cap), "Invalid capacity");

        regions[regionKey] = RegionData({
            regionName: regionName,
            encryptedPopulation: pop,
            encryptedDemandIndex: dem,
            encryptedCapacityScore: cap,
            areaSize: areaSize,
            serviceUnits: serviceUnits,
            submitter: msg.sender,
            createdAt: block.timestamp,
            populationDecrypted: false,
            demandDecrypted: false,
            capacityDecrypted: false,
            clearPopulation: 0,
            clearDemandIndex: 0,
            clearCapacityScore: 0
        });

        FHE.allowThis(pop);
        FHE.allowThis(dem);
        FHE.allowThis(cap);

        FHE.makePubliclyDecryptable(pop);
        FHE.makePubliclyDecryptable(dem);
        FHE.makePubliclyDecryptable(cap);

        regionKeys.push(regionKey);

        emit RegionRegistered(regionKey, msg.sender);
    }

    function computeOptimization(bytes32 regionKey) external {
        RegionData storage r = regions[regionKey];
        require(r.createdAt != 0, "Unknown region");

        euint64 weightedPop = FHE.cast(r.encryptedPopulation, 64);
        euint64 weightedDem = FHE.cast(r.encryptedDemandIndex, 64);

        euint64 score = weightedPop + weightedDem + r.encryptedCapacityScore;

        results[regionKey] = OptimizationResult({
            encryptedScore: score,
            decrypted: false,
            clearScore: 0,
            computedAt: block.timestamp
        });

        FHE.allowThis(score);
        FHE.makePubliclyDecryptable(score);

        emit OptimizationStored(regionKey);
    }

    function verifyPopulation(
        bytes32 regionKey,
        bytes calldata clearValue,
        bytes calldata proof
    ) external {
        RegionData storage r = regions[regionKey];
        require(r.createdAt != 0, "Unknown region");
        require(!r.populationDecrypted, "Already verified");

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(r.encryptedPopulation);

        FHE.checkSignatures(cts, clearValue, proof);

        uint32 value = abi.decode(clearValue, (uint32));
        r.clearPopulation = value;
        r.populationDecrypted = true;

        emit PopulationVerified(regionKey, value);
    }

    function verifyDemand(
        bytes32 regionKey,
        bytes calldata clearValue,
        bytes calldata proof
    ) external {
        RegionData storage r = regions[regionKey];
        require(r.createdAt != 0, "Unknown region");
        require(!r.demandDecrypted, "Already verified");

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(r.encryptedDemandIndex);

        FHE.checkSignatures(cts, clearValue, proof);

        uint32 value = abi.decode(clearValue, (uint32));
        r.clearDemandIndex = value;
        r.demandDecrypted = true;

        emit DemandVerified(regionKey, value);
    }

    function verifyCapacity(
        bytes32 regionKey,
        bytes calldata clearValue,
        bytes calldata proof
    ) external {
        RegionData storage r = regions[regionKey];
        require(r.createdAt != 0, "Unknown region");
        require(!r.capacityDecrypted, "Already verified");

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(r.encryptedCapacityScore);

        FHE.checkSignatures(cts, clearValue, proof);

        uint64 value = abi.decode(clearValue, (uint64));
        r.clearCapacityScore = value;
        r.capacityDecrypted = true;

        emit CapacityVerified(regionKey, value);
    }

    function verifyOptimization(
        bytes32 regionKey,
        bytes calldata clearValue,
        bytes calldata proof
    ) external {
        OptimizationResult storage res = results[regionKey];
        require(res.computedAt != 0, "No result");
        require(!res.decrypted, "Already verified");

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(res.encryptedScore);

        FHE.checkSignatures(cts, clearValue, proof);

        uint64 value = abi.decode(clearValue, (uint64));
        res.clearScore = value;
        res.decrypted = true;
    }

    function getRegionMeta(bytes32 regionKey) external view returns (
        string memory,
        uint256,
        uint256,
        address,
        uint256
    ) {
        RegionData storage r = regions[regionKey];
        require(r.createdAt != 0, "Unknown region");

        return (
            r.regionName,
            r.areaSize,
            r.serviceUnits,
            r.submitter,
            r.createdAt
        );
    }

    function getRegionClearValues(bytes32 regionKey) external view returns (
        bool,
        bool,
        bool,
        uint32,
        uint32,
        uint64
    ) {
        RegionData storage r = regions[regionKey];
        require(r.createdAt != 0, "Unknown region");

        return (
            r.populationDecrypted,
            r.demandDecrypted,
            r.capacityDecrypted,
            r.clearPopulation,
            r.clearDemandIndex,
            r.clearCapacityScore
        );
    }

    function getOptimizationClear(bytes32 regionKey) external view returns (
        bool,
        uint64,
        uint256
    ) {
        OptimizationResult storage res = results[regionKey];
        require(res.computedAt != 0, "No result");

        return (
            res.decrypted,
            res.clearScore,
            res.computedAt
        );
    }

    function getEncryptedRegionData(bytes32 regionKey) external view returns (
        euint32,
        euint32,
        euint64
    ) {
        RegionData storage r = regions[regionKey];
        require(r.createdAt != 0, "Unknown region");

        return (
            r.encryptedPopulation,
            r.encryptedDemandIndex,
            r.encryptedCapacityScore
        );
    }

    function getEncryptedOptimization(bytes32 regionKey) external view returns (euint64) {
        OptimizationResult storage res = results[regionKey];
        require(res.computedAt != 0, "No result");
        return res.encryptedScore;
    }

    function listRegions() external view returns (bytes32[] memory) {
        return regionKeys;
    }

    function isAvailable() public pure returns (bool) {
        return true;
    }
}
