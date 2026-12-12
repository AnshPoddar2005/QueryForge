package com.portfolio.nl2sql.dataset;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/datasets")
public class CsvUploadController {

    private final CsvUploadService uploadService;

    public CsvUploadController(CsvUploadService uploadService) {
        this.uploadService = uploadService;
    }

    /** multipart/form-data with a single part named "file". */
    @PostMapping(path = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public CsvUploadService.UploadResult upload(@RequestParam("file") MultipartFile file) {
        return uploadService.upload(file);
    }

    @ExceptionHandler(CsvUploadService.CsvUploadException.class)
    public ProblemDetail handleUploadError(CsvUploadService.CsvUploadException e) {
        HttpStatus status = e.status();
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, e.getMessage());
        problem.setTitle(status.is4xxClientError() ? "Invalid CSV upload" : "Dataset storage failed");
        return problem;
    }
}
