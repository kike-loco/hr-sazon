import { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';
import gql from 'graphql-tag';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  DateTime: { input: unknown; output: unknown; }
};

export type Candidate = {
  __typename?: 'Candidate';
  id: Scalars['String']['output'];
  payload?: Maybe<Scalars['String']['output']>;
  status: Scalars['String']['output'];
  token: Scalars['String']['output'];
};

export type CandidateFilter = {
  id?: InputMaybe<StringHashFilter>;
};

export type Job = {
  __typename?: 'Job';
  contact: Scalars['String']['output'];
  employmentType?: Maybe<Scalars['String']['output']>;
  id: Scalars['String']['output'];
  jdUrl: Scalars['String']['output'];
  location?: Maybe<Scalars['String']['output']>;
  notes?: Maybe<Scalars['String']['output']>;
  requiredFields?: Maybe<Array<Scalars['String']['output']>>;
  status: Scalars['String']['output'];
  title: Scalars['String']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type JobFilter = {
  id?: InputMaybe<StringHashFilter>;
};

export type JobPatch = {
  contact?: InputMaybe<Scalars['String']['input']>;
  employmentType?: InputMaybe<Scalars['String']['input']>;
  jdUrl?: InputMaybe<Scalars['String']['input']>;
  location?: InputMaybe<Scalars['String']['input']>;
  notes?: InputMaybe<Scalars['String']['input']>;
  requiredFields?: InputMaybe<Array<Scalars['String']['input']>>;
  status?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
  updatedAt?: InputMaybe<Scalars['DateTime']['input']>;
};

export type Mutation = {
  __typename?: 'Mutation';
  updateJob?: Maybe<UpdateJobPayload>;
};


export type MutationUpdateJobArgs = {
  input: UpdateJobInput;
};

export type Query = {
  __typename?: 'Query';
  getCandidate?: Maybe<Candidate>;
  getJob?: Maybe<Job>;
  queryJob?: Maybe<Array<Maybe<Job>>>;
};


export type QueryGetCandidateArgs = {
  id: Scalars['String']['input'];
};


export type QueryGetJobArgs = {
  id: Scalars['String']['input'];
};

export type StringHashFilter = {
  eq?: InputMaybe<Scalars['String']['input']>;
};

export type Subscription = {
  __typename?: 'Subscription';
  getCandidate?: Maybe<Candidate>;
  getJob?: Maybe<Job>;
  queryJob?: Maybe<Array<Maybe<Job>>>;
};


export type SubscriptionGetCandidateArgs = {
  id: Scalars['String']['input'];
};


export type SubscriptionGetJobArgs = {
  id: Scalars['String']['input'];
};

export type UpdateJobInput = {
  filter: JobFilter;
  set?: InputMaybe<JobPatch>;
};

export type UpdateJobPayload = {
  __typename?: 'UpdateJobPayload';
  job?: Maybe<Array<Maybe<Job>>>;
};

/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type SubscribeCandidateQueryVariables = Exact<{
  id: string;
}>;


export type SubscribeCandidateQuery = { getCandidate: { id: string, token: string, status: string, payload: string | null } | null };

export type QueryJobsQueryVariables = Exact<{ [key: string]: never; }>;


export type QueryJobsQuery = { queryJob: Array<{ id: string, title: string, jdUrl: string, contact: string, location: string | null, employmentType: string | null, notes: string | null, status: string, requiredFields: Array<string> | null, updatedAt: unknown } | null> | null };

export type GetJobQueryVariables = Exact<{
  id: string;
}>;


export type GetJobQuery = { getJob: { id: string, title: string, jdUrl: string, contact: string, location: string | null, employmentType: string | null, notes: string | null, status: string, requiredFields: Array<string> | null, updatedAt: unknown } | null };

export type SubscribeJobsQueryVariables = Exact<{ [key: string]: never; }>;


export type SubscribeJobsQuery = { queryJob: Array<{ id: string, title: string, jdUrl: string, contact: string, location: string | null, employmentType: string | null, notes: string | null, status: string, requiredFields: Array<string> | null, updatedAt: unknown } | null> | null };

export type SubscribeJobQueryVariables = Exact<{
  id: string;
}>;


export type SubscribeJobQuery = { getJob: { id: string, title: string, jdUrl: string, contact: string, location: string | null, employmentType: string | null, notes: string | null, status: string, requiredFields: Array<string> | null, updatedAt: unknown } | null };

export type UpdateJobRequiredFieldsMutationVariables = Exact<{
  id: string;
  requiredFields?: Array<string> | string | null | undefined;
  updatedAt: unknown;
}>;


export type UpdateJobRequiredFieldsMutation = { updateJob: { job: Array<{ id: string, requiredFields: Array<string> | null, updatedAt: unknown } | null> | null } | null };


export const SubscribeCandidateDocument = gql`
    query SubscribeCandidate($id: String!) {
  getCandidate(id: $id) {
    id
    token
    status
    payload
  }
}
    ` as unknown as DocumentNode<SubscribeCandidateQuery, SubscribeCandidateQueryVariables>;
export const QueryJobsDocument = gql`
    query QueryJobs {
  queryJob {
    id
    title
    jdUrl
    contact
    location
    employmentType
    notes
    status
    requiredFields
    updatedAt
  }
}
    ` as unknown as DocumentNode<QueryJobsQuery, QueryJobsQueryVariables>;
export const GetJobDocument = gql`
    query GetJob($id: String!) {
  getJob(id: $id) {
    id
    title
    jdUrl
    contact
    location
    employmentType
    notes
    status
    requiredFields
    updatedAt
  }
}
    ` as unknown as DocumentNode<GetJobQuery, GetJobQueryVariables>;
export const SubscribeJobsDocument = gql`
    query SubscribeJobs {
  queryJob {
    id
    title
    jdUrl
    contact
    location
    employmentType
    notes
    status
    requiredFields
    updatedAt
  }
}
    ` as unknown as DocumentNode<SubscribeJobsQuery, SubscribeJobsQueryVariables>;
export const SubscribeJobDocument = gql`
    query SubscribeJob($id: String!) {
  getJob(id: $id) {
    id
    title
    jdUrl
    contact
    location
    employmentType
    notes
    status
    requiredFields
    updatedAt
  }
}
    ` as unknown as DocumentNode<SubscribeJobQuery, SubscribeJobQueryVariables>;
export const UpdateJobRequiredFieldsDocument = gql`
    mutation UpdateJobRequiredFields($id: String!, $requiredFields: [String!], $updatedAt: DateTime!) {
  updateJob(
    input: {
      filter: { id: { eq: $id } }
      set: { requiredFields: $requiredFields, updatedAt: $updatedAt }
    }
  ) {
    job {
      id
      requiredFields
      updatedAt
    }
  }
}
    ` as unknown as DocumentNode<UpdateJobRequiredFieldsMutation, UpdateJobRequiredFieldsMutationVariables>;