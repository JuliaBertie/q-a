// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {SepoliaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/**
 * QaaPlatform: 单合约实现 ERC20 代币与问答业务
 */
contract QaaPlatform is ERC20, Ownable, SepoliaConfig {
    struct Question {
        address asker;
        string contentCid; // 可为明文/哈希/CID
        uint256 bounty; // 以本合约代币计价
        bool open;
        uint256 bestAnswerId; // 0 表示未选择
        uint256 createdAt;
    }

    // FHE-enabled per-question score (encrypted)
    mapping(uint256 => euint32) private questionScores;

    /// @notice Return encrypted score handle for a question
    function getQuestionScore(uint256 questionId) external view returns (euint32) {
        require(questionId < questions.length, "invalid question");
        return questionScores[questionId];
    }

    /// @notice Increment question score by encrypted value (FHE)
    /// @param questionId The question id
    /// @param inputEuint32 The encrypted input value
    /// @param inputProof The input proof from Relayer SDK or mock
    function incQuestionScore(uint256 questionId, externalEuint32 inputEuint32, bytes calldata inputProof) external {
        require(questionId < questions.length, "invalid question");
        euint32 v = FHE.fromExternal(inputEuint32, inputProof);
        questionScores[questionId] = FHE.add(questionScores[questionId], v);
        FHE.allowThis(questionScores[questionId]);
        FHE.allow(questionScores[questionId], msg.sender);
    }

    /// @notice Decrement question score by encrypted value (FHE)
    /// @param questionId The question id
    /// @param inputEuint32 The encrypted input value
    /// @param inputProof The input proof from Relayer SDK or mock
    function decQuestionScore(uint256 questionId, externalEuint32 inputEuint32, bytes calldata inputProof) external {
        require(questionId < questions.length, "invalid question");
        euint32 v = FHE.fromExternal(inputEuint32, inputProof);
        questionScores[questionId] = FHE.sub(questionScores[questionId], v);
        FHE.allowThis(questionScores[questionId]);
        FHE.allow(questionScores[questionId], msg.sender);
    }

    struct Answer {
        address responder;
        uint256 questionId;
        string contentCid;
        uint256 createdAt;
    }

    Question[] private questions;
    Answer[] private answers;
    mapping(uint256 => uint256[]) private questionIdToAnswerIds;

    event QuestionAsked(uint256 indexed questionId, address indexed asker, uint256 bounty);
    event AnswerSubmitted(uint256 indexed answerId, uint256 indexed questionId, address indexed responder);
    event BestAnswerSelected(uint256 indexed questionId, uint256 indexed answerId, address indexed responder, uint256 reward);

    constructor(string memory name_, string memory symbol_, uint256 initialSupply) ERC20(name_, symbol_) Ownable(msg.sender) {
        _mint(msg.sender, initialSupply);
    }

    function askQuestion(string calldata contentCid, uint256 bounty) external returns (uint256 questionId) {
        if (bounty > 0) {
            transferFrom(msg.sender, address(this), bounty);
        }

        questions.push(Question({
            asker: msg.sender,
            contentCid: contentCid,
            bounty: bounty,
            open: true,
            bestAnswerId: 0,
            createdAt: block.timestamp
        }));
        questionId = questions.length - 1;
        emit QuestionAsked(questionId, msg.sender, bounty);
    }

    function answerQuestion(uint256 questionId, string calldata contentCid) external returns (uint256 answerId) {
        require(questionId < questions.length, "invalid question");
        require(questions[questionId].open, "closed");
        answers.push(Answer({
            responder: msg.sender,
            questionId: questionId,
            contentCid: contentCid,
            createdAt: block.timestamp
        }));
        answerId = answers.length - 1;
        questionIdToAnswerIds[questionId].push(answerId);
        emit AnswerSubmitted(answerId, questionId, msg.sender);
    }

    function selectBestAnswer(uint256 questionId, uint256 answerId) external {
        require(questionId < questions.length, "invalid question");
        Question storage q = questions[questionId];
        require(msg.sender == q.asker, "not asker");
        require(q.open, "already closed");
        require(answerId < answers.length && answers[answerId].questionId == questionId, "invalid answer");

        q.bestAnswerId = answerId + 1; // 1-based 标记
        q.open = false;
        uint256 reward = q.bounty;
        if (reward > 0) {
            _transfer(address(this), answers[answerId].responder, reward);
        }
        emit BestAnswerSelected(questionId, answerId, answers[answerId].responder, reward);
    }

    // 只读视图
    function getQuestion(uint256 questionId) external view returns (
        address asker,
        string memory contentCid,
        uint256 bounty,
        bool open,
        uint256 bestAnswerId,
        uint256 createdAt
    ) {
        require(questionId < questions.length, "invalid question");
        Question storage q = questions[questionId];
        return (q.asker, q.contentCid, q.bounty, q.open, q.bestAnswerId, q.createdAt);
    }

    function getAnswerIds(uint256 questionId) external view returns (uint256[] memory) {
        require(questionId < questions.length, "invalid question");
        return questionIdToAnswerIds[questionId];
    }

    function getQuestionsCount() external view returns (uint256) {
        return questions.length;
    }

    function getAnswer(uint256 answerId) external view returns (
        address responder,
        uint256 questionId,
        string memory contentCid,
        uint256 createdAt
    ) {
        require(answerId < answers.length, "invalid answer");
        Answer storage a = answers[answerId];
        return (a.responder, a.questionId, a.contentCid, a.createdAt);
    }

    // 管理员可增发奖励池
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}


